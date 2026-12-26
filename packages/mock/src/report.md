~~~
$quill: security_report@0.1
title: Harbor Point Security Review
client: Harbor Point Transit
date: 2026-12-20
~~~

We tested the staff portal over two weeks.

# Scope

The review covered the login and scheduling pages.

~~~
$kind: finding
severity: high
score: 8.1
$ext:
  editor:
    title: SQL injection in the login form
~~~

The login form builds its query from typed text.

# How we found it

A single quote in the username field returned a database error.

~~~
$kind: finding
severity: low
~~~

The staging host accepts TLS 1.0.
