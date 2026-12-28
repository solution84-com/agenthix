import { action, page, query, route, type Spec } from "@wasp.sh/spec";
import { WorkingWithYouPage } from "./pages/WorkingWithYouPage" with { type: "ref" };
import { getWorkingWithYou, saveWorkingWithYou } from "./operations" with { type: "ref" };

export const workingWithYouSpec: Spec = [
  route("WorkingWithYouRoute", "/settings/working-with-you", page(WorkingWithYouPage, { authRequired: true })),
  query(getWorkingWithYou, { entities: ["UserSettings", "User"] }),
  action(saveWorkingWithYou, { entities: ["UserSettings"] }),
];
