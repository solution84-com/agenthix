import { action, page, query, route, type Spec } from "@wasp.sh/spec";
import { addToMilestone, createMilestone, deleteMilestone, releaseMilestone, reopenMilestone, takeOffMilestone, updateMilestone } from "./milestoneOperations" with { type: "ref" };
import { getMilestoneActivity } from "./milestoneActivityRead" with { type: "ref" };
import { getMilestoneElsewhere } from "./milestoneElsewhere" with { type: "ref" };
import { getMilestoneByKey, getMilestoneChoices, getMilestoneOutOfSight, getMilestones } from "./milestoneReads" with { type: "ref" };
import { getNoMilestoneTasks } from "./noMilestoneRead" with { type: "ref" };
import { getOperationalTasks } from "./operationalRead" with { type: "ref" };
import { getProjectOverview } from "./overviewRead" with { type: "ref" };
import { MilestoneRoutePage } from "./pages/MilestoneRoutePage" with { type: "ref" };
import { RoadmapPage } from "./pages/RoadmapPage" with { type: "ref" };
import { getReleasedMilestones, getRoadmap } from "./roadmapRead" with { type: "ref" };
import { getRoadmapWork } from "./roadmapWork" with { type: "ref" };
import { getSubtasks, getSubtasksOutOfSight } from "./subtasks" with { type: "ref" };
import { getTimelineRows } from "./timelineRows" with { type: "ref" };

export const roadmapSpec: Spec = [
    route("RoadmapRoute", "/roadmap", page(RoadmapPage, { authRequired: true })),
    route("MilestoneRoute", "/milestones/:milestoneKey", page(MilestoneRoutePage, { authRequired: true })),
    query(getSubtasks, { entities: ["Task", "TaskBlock", "Milestone", "Project"] }),
    query(getSubtasksOutOfSight, { entities: ["Task", "TaskActivity", "Project", "User"] }),
    query(getRoadmap, { entities: ["Milestone", "Task", "TaskBlock", "Project"] }),
    query(getReleasedMilestones, { entities: ["Milestone", "Task", "TaskBlock", "Project"] }),
    query(getTimelineRows, { entities: ["Milestone", "Task", "Project"] }),
    query(getNoMilestoneTasks, { entities: ["Milestone", "Task", "Project"] }),
    query(getOperationalTasks, { entities: ["Milestone", "Task", "Project", "Agent"] }),
    query(getRoadmapWork, { entities: ["Task", "Sprint"] }),
    query(getProjectOverview, { entities: ["Milestone", "Task", "TaskActivity", "Project", "Agent", "User"] }),
    query(getMilestones, { entities: ["Milestone", "Task", "Project"] }),
    query(getMilestoneChoices, { entities: ["Milestone", "Project"] }),
    query(getMilestoneByKey, { entities: ["Milestone", "Task", "Project"] }),
    query(getMilestoneElsewhere, { entities: ["Milestone", "Task", "Project"] }),
    query(getMilestoneOutOfSight, { entities: ["Milestone", "Task", "TaskActivity", "Project", "User"] }),
    query(getMilestoneActivity, { entities: ["Milestone", "MilestoneActivity", "Task", "Project"] }),
    action(addToMilestone, { entities: ["Milestone", "MilestoneActivity", "Task", "TaskActivity"] }),
    action(createMilestone, { entities: ["Milestone", "MilestoneActivity"] }),
    action(updateMilestone, { entities: ["Milestone", "MilestoneActivity"] }),
    action(deleteMilestone, { entities: ["Milestone", "MilestoneActivity", "Task"] }),
    action(releaseMilestone, { entities: ["Milestone", "MilestoneActivity"] }),
    action(reopenMilestone, { entities: ["Milestone", "MilestoneActivity"] }),
    action(takeOffMilestone, { entities: ["Milestone", "MilestoneActivity", "Task", "TaskActivity"] }),
];
