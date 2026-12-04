import { action, page, query, route, type Spec } from "@wasp.sh/spec";
import { AllSpacesPage } from "./pages/AllSpacesPage" with { type: "ref" };
import { SpaceOverviewPage } from "./pages/SpaceOverviewPage" with { type: "ref" };
import { SpaceProjectsPage, YourSpaceProjectsPage } from "./pages/SpaceProjectsPage" with { type: "ref" };
import { SpacePeoplePage } from "./pages/SpacePeoplePage" with { type: "ref" };
import { SpaceSettingsPage } from "./pages/SpaceSettingsPage" with { type: "ref" };
import { createSpace, changeSpaceKey, updateSpace, appointSpaceAdmin } from "./spaceActions" with { type: "ref" };
import { addSpaceMember, setSpaceMemberRole, removeSpaceMember, getSpacePeople } from "./spacePeople" with { type: "ref" };
import { getSpacesWithNoAdmin } from "./spacesWithNoAdmin" with { type: "ref" };
import { getSpace, getSpaces, getProjectSpaces } from "./spaceViewQueries" with { type: "ref" };

export const spacesSpec: Spec = [
    route("AllSpacesRoute", "/spaces", page(AllSpacesPage, { authRequired: true })),
    route("SpaceOverviewRoute", "/spaces/:spaceKey", page(SpaceOverviewPage, { authRequired: true })),
    route("SpaceProjectsRoute", "/spaces/:spaceKey/projects", page(SpaceProjectsPage, { authRequired: true })),
    route("SpacePeopleRoute", "/spaces/:spaceKey/people", page(SpacePeoplePage, { authRequired: true })),
    route("SpaceSettingsRoute", "/spaces/:spaceKey/settings", page(SpaceSettingsPage, { authRequired: true })),
    // Your space's Overview and Settings are `/space` itself (chat.wasp.ts); its key is never shown.
    route("YourSpaceProjectsRoute", "/space/projects", page(YourSpaceProjectsPage, { authRequired: true })),
    query(getSpacePeople, { entities: ["Space", "SpaceMember", "User"] }),
    query(getSpacesWithNoAdmin, { entities: ["Space", "SpaceMember", "UserSettings"] }),
    query(getSpace, { entities: ["Space", "SpaceMember", "Project", "ProjectMember", "User", "UserSettings", "Task", "AgentSession"] }),
    query(getSpaces, { entities: ["Space", "SpaceMember", "Project", "ProjectMember", "User", "UserSettings", "Task", "AgentSession"] }),
    query(getProjectSpaces, { entities: ["Space", "SpaceMember", "Project", "ProjectMember", "User", "UserSettings", "Task", "AgentSession"] }),
    action(createSpace, { entities: ["Space", "SpaceMember", "User", "UserSettings"] }),
    action(changeSpaceKey, { entities: ["Space", "UserSettings"] }),
    action(updateSpace, { entities: ["Space", "SpaceMember", "ExecutionSite"] }),
    action(appointSpaceAdmin, { entities: ["Space", "SpaceMember", "User", "UserSettings"] }),
    action(addSpaceMember, { entities: ["Space", "SpaceMember", "User", "UserSettings"] }),
    action(setSpaceMemberRole, { entities: ["Space", "SpaceMember"] }),
    action(removeSpaceMember, { entities: ["Space", "SpaceMember"] }),
];
