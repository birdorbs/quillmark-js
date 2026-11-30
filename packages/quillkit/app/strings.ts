// Every word the app says, keyed, so an author rewords or translates it from `App.yaml`
// (`strings.app`). A key that inserts a value is a function, and `App.yaml` cannot set it.

export interface AppStrings {
	cantLoad: string;
	cantRender: string;
	cantOpen: string;
	gone: string;
	fixFields: string;
	cantPrint: string;
	loading: string;
	pageLoading: string;
	myDocuments: string;
	print: string;
	downloadWord: string;
	downloadPdf: string;
	preparing: string;
	downloadMarkdown: string;
	updateToLatest: string;
	retired: string;
	visiblePane: string;
	form: string;
	page: string;
	builtWith: string;
	forms: string;
	newDocument: string;
	close: string;
	savedHere: string;
	keepsNothing: string;
	untitled: string;
	markdown: string;
	deleteDocument: string;
	clearAll: string;
	nothingSaved: string;
	confirmDelete: (title: string) => string;
	confirmClearAll: string;
	updateExplained: string;
	cancel: string;
	update: string;
	fileUntitled: string;
}

export const DEFAULT_APP_STRINGS: AppStrings = {
	cantLoad: "This app can't load right now.",
	cantRender: "This form can't render right now.",
	cantOpen: "This document can't open right now.",
	gone: 'This document was made with a form this app no longer has.',
	fixFields: 'Some answers need fixing before the page can update.',
	cantPrint: 'This browser blocked printing. Download the PDF and print that.',
	loading: 'Loading…',
	pageLoading: 'Loading the page…',
	myDocuments: 'My documents',
	print: 'Print',
	downloadWord: 'Download Word',
	downloadPdf: 'Download PDF',
	preparing: 'Preparing…',
	downloadMarkdown: 'Download .md',
	updateToLatest: 'Update to the latest form',
	retired: 'This document uses an earlier version of this form.',
	visiblePane: 'Visible pane',
	form: 'Form',
	page: 'Page',
	builtWith: 'Built with',
	forms: 'Forms',
	newDocument: 'New',
	close: 'Close',
	savedHere: 'Saved in this browser only.',
	keepsNothing: 'This browser is keeping no documents.',
	untitled: 'Untitled',
	markdown: '.md',
	deleteDocument: 'Delete',
	clearAll: 'Clear all',
	nothingSaved: 'Nothing saved yet. A document is saved as soon as you start filling it in.',
	confirmDelete: (title) => `Delete "${title}" from this browser?`,
	confirmClearAll: 'Delete every document this browser keeps for this app?',
	updateExplained:
		'Your answers move onto the latest version of this form. Anything it no longer asks for is dropped, so keep a copy of this document first.',
	cancel: 'Cancel',
	update: 'Update',
	fileUntitled: 'document'
};

export type AppStringsInput = Partial<AppStrings>;
