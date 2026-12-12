import { makeSkin, type Skin } from '../theme/glass';

/** Liquid Glass is the only UI skin. */
export function useSkin(): Skin {
  return makeSkin(true);
}
