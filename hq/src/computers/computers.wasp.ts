import { action, page, query, route, type Spec } from "@wasp.sh/spec";
import {
    getProjectComputers, getConversationComputer, getComputersHere, getComputerSettings, updateComputerSettings, startComputer, keepComputer, releaseComputer, releaseComputerAnyway, openComputerApp,
} from "./operations" with { type: "ref" };
import { ComputersSettingsPage } from "./pages/ComputersSettingsPage" with { type: "ref" };

export const computersSpec: Spec = [
    route("OrgComputersSettingsRoute", "/admin/settings/computers", page(ComputersSettingsPage, { authRequired: true })),
    query(getProjectComputers, { entities: ["Computer", "Org", "Project", "ProjectMember"] }),
    query(getConversationComputer, { entities: ["Computer", "Conversation"] }),
    query(getComputersHere, { entities: [] }),
    query(getComputerSettings, { entities: ["Org"] }),
    action(updateComputerSettings, { entities: ["Org", "UserSettings"] }),
    action(startComputer, { entities: ["Computer"] }),
    action(keepComputer, { entities: ["Computer"] }),
    action(releaseComputer, { entities: ["Computer"] }),
    action(releaseComputerAnyway, { entities: ["Computer"] }),
    action(openComputerApp, { entities: [] }),
];
