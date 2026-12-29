**requestHeaderModifier** is correct: The `RequestHeaderModifier` filter adds/sets/removes headers on the request path (there's also ResponseHeaderModifier). `URLRewrite` changes hostname/path; `RequestMirror` mirrors traffic to another backend.

Why the others are wrong:

- **corsPolicy** — no filter has this name; CORS settings only tell browsers which sites may read a response, and adding an arbitrary header is a header-modifier job.
- **urlRewrite** — URLRewrite changes the hostname or path of the request, not its headers.
- **responseHeaderModifier** — ResponseHeaderModifier changes the headers of the response going back to the client, not of the request sent to the backend.
