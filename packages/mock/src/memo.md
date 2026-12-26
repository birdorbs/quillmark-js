~~~
$quill: usaf_memo@0.4
addressing:
  memo_for: |-
    123 OG/CC

    123 MXG/CC
  memo_from: 123 CS/SCX
  subject: "Annual Records Management Review (Suspense: 30 October 2026)"
  signature_block: |-
    JOHN B. SMITH, Maj, USAF

    Director of Operations
~~~

Each group reviews every office of record it owns by the suspense in the subject line. Group records custodians confirm two things for each office:

- The file plan lists every series the office keeps, with its disposition authority.
- Files past cutoff are staged for retirement or destruction.

~~~
$kind: indorsement
addressing:
  from: 123 OG/CC
  for: 123 CS/SCX
  signature_block: |-
    RICHARD C. ROE, Col, USAF

    Commander
$ext:
  editor:
    title: Operations Group reply
~~~

The 123 OG completed its review on 21 October 2026. All four squadron file plans are current.

~~~
$kind: indorsement
addressing:
  from: 123 MXG/CC
  for: 123 CS/SCX
  signature_block: |-
    MARY E. BROWN, Col, USAF

    Commander
~~~

The 123 MXG found two files past cutoff and has staged them for destruction.
