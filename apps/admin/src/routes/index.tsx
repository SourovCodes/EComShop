import { createFileRoute } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export const Route = createFileRoute('/')({
  component: Index,
});

function Index() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted p-8">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>EComShop Admin</CardTitle>
          <CardDescription>
            The admin panel is under construction.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Products, orders and settings will live here.
        </CardContent>
        <CardFooter className="gap-2">
          <Button>Get started</Button>
          <Button variant="outline">Learn more</Button>
        </CardFooter>
      </Card>
    </main>
  );
}
