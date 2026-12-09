import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/products')({
  component: ProductsPage,
});

function ProductsPage() {
  return (
    <div className="space-y-1">
      <h1 className="text-2xl font-semibold tracking-tight">Products</h1>
      <p className="text-sm text-muted-foreground">
        Your product list will appear here.
      </p>
    </div>
  );
}
