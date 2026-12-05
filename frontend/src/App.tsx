import { AppProvider } from "@/lib/store";
import { Shell } from "@/components/layout/shell";
import { Splash } from "@/components/brand/splash";

export default function App() {
  return (
    <AppProvider>
      <Shell />
      <Splash />
    </AppProvider>
  );
}
