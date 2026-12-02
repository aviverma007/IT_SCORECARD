import { AppProvider } from "@/lib/store";
import { Shell } from "@/components/layout/shell";

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
