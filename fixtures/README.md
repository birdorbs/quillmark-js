# fixtures

The workspace's reference quills. A dev fixture, never published.

`showcase` is the workspace's own, and declares every schema shape the JS tier draws a control for: a shape reaches the surface by being declared here.

`usaf_memo` is a copy of tonguetoquill/airmark-quiver's `usaf_memo@0.3.0`, held at `0.0.0` because it is a copy and not that release. It shows what a shipped quill asks of the surface, so it declares nothing for the tier's benefit. Re-copy it whole to move it, and let the assertions keyed to its shapes fail where they will.

`0.0.0` is under the quiver's draft floor, so a floored build leaves it out: the suite and `quillmark check` gate it from source, and a published artifact serves no draft. The harness's dev server lifts the floor and its build does not.
