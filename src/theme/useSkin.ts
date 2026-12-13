import { makeSkin, type Skin } from '../theme/glass';
import { useUi } from '../store/ui';

/** Build the active player/UI skin from the persisted UI preference. */
export function useSkin(): Skin {
  const mode = useUi((s) => s.mode);
  return makeSkin(mode === 'glass');
}
