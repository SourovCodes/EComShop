import {
  type Announcements,
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  KeyboardSensor,
  type KeyboardCoordinateGetter,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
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
import {
  type CategoryNode,
  flatten,
  projectDrop,
  visibleItems,
} from './category-tree';

/** Pixels a level is indented; dragging this far sideways changes level. */
const INDENT = 24;

/** Keyboard dragging: up and down move, left and right change the level. */
const coordinateGetter: KeyboardCoordinateGetter = (event, args) => {
  const { x, y } = args.currentCoordinates;
  if (event.code === 'ArrowRight') {
    event.preventDefault();
    return { x: x + INDENT, y };
  }
  if (event.code === 'ArrowLeft') {
    event.preventDefault();
    return { x: x - INDENT, y };
  }
  // Up and down go to the next row's place, at the row's own left edge:
  // keep the sideways shift, or the level change would be lost.
  const next = sortableKeyboardCoordinates(event, args);
  const { active, droppableRects } = args.context;
  const left = active ? droppableRects.get(active.id)?.left : undefined;
  return next && left !== undefined
    ? { x: next.x + (x - left), y: next.y }
    : next;
};

type Actions = {
  /** False while the arrangement is being saved. */
  canMove: boolean;
  /** False while there are unsaved moves: edit after saving them. */
  canEdit: boolean;
  /** `activeId` dropped over `overId`, now under `parentId`. */
  onMove: (activeId: string, overId: string, parentId: string | null) => void;
  onEdit: (node: CategoryNode) => void;
  onAddUnder: (node: CategoryNode) => void;
};

/**
 * A shop's categories as one list, like a WordPress menu. A row is dragged
 * by its handle (mouse, touch, or Space and the arrow keys): up or down to
 * change its place, right or left to go a level deeper or up. What is
 * under it moves along.
 */
export function CategoryTreeView({
  tree,
  ...actions
}: { tree: CategoryNode[] } & Actions) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [drag, setDrag] = useState<{
    activeId: string;
    overId: string;
    offset: number;
  } | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter }),
  );

  const nodes = new Map(flatten(tree).map((node) => [node.id, node]));
  // What is under the dragged row is hidden while it moves (it goes along).
  const items = visibleItems(
    tree,
    drag ? new Set([...collapsed, drag.activeId]) : collapsed,
  );
  const projected = drag
    ? projectDrop(items, drag.activeId, drag.overId, drag.offset, INDENT)
    : null;

  // What screen readers hear: names, not ids.
  const name = (id: string | number) => nodes.get(String(id))?.name ?? '';
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${name(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${name(active.id)} is at ${name(over.id)}.` : undefined,
    onDragEnd: ({ active }) =>
      `${name(active.id)} was dropped. Save changes to keep it.`,
    onDragCancel: ({ active }) => `Moving ${name(active.id)} was cancelled.`,
  };

  const toggle = (id: string) =>
    setCollapsed((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  function onDragStart({ active }: DragStartEvent) {
    setDrag({
      activeId: String(active.id),
      overId: String(active.id),
      offset: 0,
    });
  }
  function onDragMove({ delta }: DragMoveEvent) {
    setDrag((now) => now && { ...now, offset: delta.x });
  }
  function onDragOver({ over }: DragOverEvent) {
    if (over) setDrag((now) => now && { ...now, overId: String(over.id) });
  }
  function onDragEnd({ active, over, delta }: DragEndEvent) {
    setDrag(null);
    if (!over) return;
    // From the end event itself: the last over row may not be in state yet.
    const { parentId } = projectDrop(
      items,
      String(active.id),
      String(over.id),
      delta.x,
      INDENT,
    );
    actions.onMove(String(active.id), String(over.id), parentId);
    // Show where it went: open its new parent and those above.
    setCollapsed((set) => {
      const next = new Set(set);
      for (let id = parentId; id; id = nodes.get(id)?.parentId ?? null) {
        next.delete(id);
      }
      return next.size === set.size ? set : next;
    });
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{ announcements }}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDrag(null)}
    >
      <SortableContext
        items={items.map((item) => item.id)}
        strategy={verticalListSortingStrategy}
      >
        <ul className="rounded-lg border">
          {items.map((item) => {
            const node = nodes.get(item.id)!;
            const dragging = drag?.activeId === item.id;
            return (
              <Row
                key={item.id}
                node={node}
                depth={dragging && projected ? projected.depth : item.depth}
                open={!collapsed.has(item.id)}
                carried={dragging ? flatten(node.children).length : 0}
                onToggle={toggle}
                {...actions}
              />
            );
          })}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function Row({
  node,
  depth,
  open,
  carried,
  onToggle,
  ...actions
}: {
  node: CategoryNode;
  depth: number;
  open: boolean;
  /** Categories moving along with this one while it is dragged. */
  carried: number;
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
  } = useSortable({ id: node.id, disabled: !actions.canMove });
  const hasChildren = node.children.length > 0;
  return (
    <li
      ref={setNodeRef}
      // Only up and down: the indent shows where it would land.
      style={{
        transform: CSS.Translate.toString(transform && { ...transform, x: 0 }),
        transition,
      }}
      className={cn(
        'relative border-b bg-background last:border-b-0',
        isDragging && 'z-10 shadow-lg',
      )}
    >
      <div
        className="flex items-center gap-1 py-1.5 pr-2"
        style={{ paddingLeft: `calc(0.5rem + ${depth * INDENT}px)` }}
      >
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          disabled={!actions.canMove}
          aria-label={`Move ${node.name}: Space to pick up, up and down arrows to move, left and right to change the level, Space to drop`}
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
              className={cn(
                'size-4 transition-transform',
                open && carried === 0 && 'rotate-90',
              )}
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
          disabled={!actions.canEdit}
          className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 rounded-md px-1 py-0.5 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:hover:bg-transparent"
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
        {carried > 0 && (
          <Badge variant="secondary">
            + {formatQuantity(carried, 'subcategory', 'subcategories')}
          </Badge>
        )}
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
          disabled={!actions.canEdit}
          onClick={() => actions.onAddUnder(node)}
          aria-label={`Add a category under ${node.name}`}
          title="Add a category under it"
        >
          <PlusIcon />
        </Button>
      </div>
    </li>
  );
}
