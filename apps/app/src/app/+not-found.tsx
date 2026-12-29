import { Screen } from '@/components/shell';
import { Empty, PageTitle } from '@/components/states';

export default function NotFound() {
  return (
    <Screen>
      <PageTitle>Page not found</PageTitle>
      <Empty title="This page doesn’t exist">Use the menu or the search box to find what you were looking for.</Empty>
    </Screen>
  );
}
