/** The one name a reader fetches that carries no digest: the catalog, and where every
 *  other name is read off. */
export const INDEX = 'quiver.json';

/**
 * The artifact's format, stamped into `quiver.json` and read at exactly this value (INVARIANTS
 * §"The format is read before anything else is believed"). A change a reader of the previous shape would misread or refuse moves it;
 * an added field a reader can skip does not. Format 4 is the catalog alone, one `.quill` bundle
 * per quill, and no collection `name`.
 */
export const FORMAT = 4;
