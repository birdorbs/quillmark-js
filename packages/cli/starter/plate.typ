#import "@local/quillmark-helper:0.2.0" as qm

// The plate is a Typst file that prints a document: `qm.data` holds what the
// document filled in, by the field names in Quill.yaml. Print a field with
// `qm.ink(qm.data, "name")`, which lets a click on the preview open that field.
#set page(paper: "us-letter", margin: 1in)
#set text(size: 11pt)

#text(size: 16pt, weight: "bold", qm.ink(qm.data, "sender"))

#align(right, qm.ink(qm.data, "date", "[month repr:long] [day padding:none], [year]"))

// A text field nobody answered is `""`, so guard what should not print blank.
#if qm.data.recipient != "" [Dear #qm.ink(qm.data, "recipient"),]

// The body is the Markdown below the document's fields.
#qm.data.at("$body", default: "")

#v(1em)
Sincerely,

#qm.ink(qm.data, "sender")
