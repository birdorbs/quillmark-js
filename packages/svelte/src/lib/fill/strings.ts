/** @experimental */
export interface FillStrings {
	/** A box nothing in the document fills: the person who receives the PDF fills it. */
	signer: string;
	/** A signature box. */
	signature: string;
	/** A box in a card the document does not hold yet, by the card's kind. */
	vacant: (kind: string) => string;
	/** The button that opens a box's note to all of a description it cuts short. */
	moreNote: string;
	/** The button that cuts an opened note short again. */
	lessNote: string;
	/** Heard and shown on a box whose text the page cuts off. */
	overflows: string;
	/** On a box holding a character the PDF's own font cannot draw. */
	unencodable: string;
	/** On a box whose text is not a value its field takes. */
	refused: string;
	/** On a date box whose text is not a date as the document writes one. */
	date: string;
	/** How a date is written, shown as a date box opens. */
	dateFormat: string;
}

/** The package's English. */
export const DEFAULT_FILL_STRINGS: FillStrings = {
	signer: 'Filled in on the finished PDF',
	signature: 'Signed on the finished PDF',
	vacant: (kind) => `Add a ${kind} to fill this in`,
	moreNote: 'More',
	lessNote: 'Less',
	overflows: 'Some of this text does not fit the box.',
	unencodable: 'A character here prints as a question mark.',
	refused: "This field can't hold that.",
	date: 'Enter the date as YYYY-MM-DD.',
	dateFormat: 'YYYY-MM-DD'
};

/** A consumer's wording: any subset, the rest the package's. */
export type FillStringsInput = Partial<FillStrings>;

export function mergeFillStrings(custom: FillStringsInput | undefined): FillStrings {
	return custom ? { ...DEFAULT_FILL_STRINGS, ...custom } : DEFAULT_FILL_STRINGS;
}
