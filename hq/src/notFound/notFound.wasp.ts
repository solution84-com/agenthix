import { page, route, type Spec } from "@wasp.sh/spec";
import { NotFoundPage } from "./NotFoundPage" with { type: "ref" };

export const notFoundSpec: Spec = [
    // Every address no other route has. The router ranks it below all of them, wherever it is declared, and the server's
    // own addresses and the built files are answered before the app is. Signed out too, so not authRequired.
    route("NotFoundRoute", "*", page(NotFoundPage)),
];
