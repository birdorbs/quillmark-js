// What a figure is: one picture alone in its paragraph, one table or one code block, and its caption,
// as the store reads one. A figure node of any other shape is what it holds (`decode.ts`,
// `figure.ts`).
import type { Node as PMNode } from 'prosemirror-model';

export const isImage = (node: PMNode | null | undefined): node is PMNode =>
	node?.type.name === 'island_inline' && node.attrs.islandType === 'image';

/** A block that takes a caption: a table, a code block, or a picture alone in its paragraph. */
export function captionable(node: PMNode): boolean {
	const { name } = node.type;
	if (name === 'island_block' || name === 'code_block') return true;
	return name === 'paragraph' && node.childCount === 1 && isImage(node.firstChild);
}

const isCaption = (node: PMNode): boolean => node.type.name === 'caption';

/** `figure`'s caption. */
export const captionOf = (figure: PMNode): PMNode | undefined => figure.children.find(isCaption);

/** What `figure` stands around. */
export const blockOf = (figure: PMNode): PMNode =>
	figure.children.find((node) => !isCaption(node))!;

/** Whether the store reads `figure`, valid against the schema, as one: around what takes a caption,
 *  with a caption or an attribute to keep. */
export const isSound = (figure: PMNode): boolean =>
	captionable(blockOf(figure)) &&
	(!!captionOf(figure) || Object.keys(figure.attrs.props as object).length > 0);
