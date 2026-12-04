import { useStore } from './store';
import { Lobby } from './components/Lobby';
import { Studio } from './components/Studio';
import { CalibModal, Toast, WaitOverlay } from './components/Overlays';

export function App() {
  const screen = useStore(s => s.screen);
  return <>
    {screen === 'lobby' ? <Lobby /> : <Studio />}
    <WaitOverlay />
    <CalibModal />
    <Toast />
  </>;
}
