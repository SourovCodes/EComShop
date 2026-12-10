import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ChevronRightIcon,
  GripVerticalIcon,
  ImageIcon,
  PlusIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatQuantity } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CategoryNode } from './category-tree';

type Actions = {
  /** False while a change of order is being saved. */
  canReorder: boolean;
  onReorder: (parentId: string | null, ids: string[]) => void;
  onEdit: (node: CategoryNode) => void;
  onAddUnder: (node: CategoryNode) => void;
};

/**
 * A shop's categories, one level inside another. Each level is ordered by
 * dragging its rows by the handle (mouse, touch, or Space and the arrow
 * keys); moving to another level goes through the edit panel's Parent.
 */
export function CategoryTreeView({
  tree,
  ...actions
}: { tree: CategoryNode[] } & Actions) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setCollapsed((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <div className="rounded-lg border">
      <Level
        nodes={tree}
        parentId={null}
        collapsed={collapsed}
        onToggle={toggle}
        {...actions}
      />
    </div>
  );
}

function Level({
  nodes,
  parentId,
  collapsed,
  onToggle,
  ...actions
}: {
  nodes: CategoryNode[];
  parentId: string | null;
  collapsed: ReadonlySet<string>;
  onToggle: (id: string) => void;
} & Actions) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const ids = nodes.map((node) => node.id);
    actions.onReorder(
      parentId,
      arrayMove(
        ids,
        ids.indexOf(String(active.id)),
        ids.indexOf(String(over.id)),
      ),
    );
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
    >
      <SortableContext
        items={nodes.map((node) => node.id)}
        strategy={verticalListSortingStrategy}
      >
        <ul>
          {nodes.map((node) => (
            <Row
              key={node.id}
              node={node}
              collapsed={collapsed}
              onToggle={onToggle}
              {...actions}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function Row({
  node,
  collapsed,
  onToggle,
  ...actions
}: {
  node: CategoryNode;
  collapsed: ReadonlySet<string>;
  onToggle: (id: string) => void;
} & Actions) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: node.id, disabled: !actions.canReorder });
  const open = !collapsed.has(node.id);
  const hasChildren = node.children.length > 0;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'relative border-b bg-background last:border-b-0',
        isDragging && 'z-10 shadow-lg',
      )}
    >
      <div
        className="flex items-center gap-1 py-1.5 pr-2"
        style={{ paddingLeft: `${0.5 + node.depth * 1.5}rem` }}
      >
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          disabled={!actions.canReorder}
          aria-label={`Move ${node.name}: Space to pick up, arrow keys to move, Space to drop`}
          className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
        >
          <GripVerticalIcon className="size-4" />
        </button>
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(node.id)}
            aria-expanded={open}
            aria-label={`${open ? 'Collapse' : 'Expand'} ${node.name}`}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
          >
            <ChevronRightIcon
              className={cn('size-4 transition-transform', open && 'rotate-90')}
            />
          </button>
        ) : (
          <span className="size-7 shrink-0" />
        )}
        {node.image ? (
          <img
            src={node.image.thumbnailUrl}
            alt=""
            loading="lazy"
            className="size-8 shrink-0 rounded-md border object-cover"
          />
        ) : (
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground/60"
            title="No picture"
          >
            <ImageIcon className="size-3.5" />
          </span>
        )}
        <button
          type="button"
          onClick={() => actions.onEdit(node)}
          className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 rounded-md px-1 py-0.5 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span
            className={cn(
              'truncate font-medium',
              (!node.active || node.hiddenByParent) && 'text-muted-foreground',
            )}
          >
            {node.name}
          </span>
          <span className="truncate font-mono text-xs text-muted-foreground">
            {node.path}
          </span>
        </button>
        <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
          {formatQuantity(node.productCount, 'product')}
        </span>
        {!node.active ? (
          <Badge variant="secondary">Inactive</Badge>
        ) : node.hiddenByParent ? (
          <Badge variant="outline" title="A category above it is inactive">
            Hidden
          </Badge>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => actions.onAddUnder(node)}
          aria-label={`Add a category under ${node.name}`}
          title="Add a category under it"
        >
          <PlusIcon />
        </Button>
      </div>
      {hasChildren && open && (
        <div className="border-t">
          <Level
            nodes={node.children}
            parentId={node.id}
            collapsed={collapsed}
            onToggle={onToggle}
            {...actions}
          />
        </div>
      )}
    </li>
  );
}
