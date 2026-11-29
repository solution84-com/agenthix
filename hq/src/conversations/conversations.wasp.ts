import { action, api, apiNamespace, page, query, route, type Spec } from "@wasp.sh/spec";
import { corsOnly as attachmentUploadCors } from "../server/middleware" with { type: "ref" };
import { getConversations, getConversation, getConversationMessages } from "./conversationQueries" with { type: "ref" };
import { getLastWrittenConversation } from "./lastWritten" with { type: "ref" };
import { getConversationInbox } from "./inbox/getConversationInbox" with { type: "ref" };
import { getProjectConversations } from "./inbox/projectConversations" with { type: "ref" };
import { getCopyPlaces } from "./copyPlaces" with { type: "ref" };
import { getStartDefaults } from "./startDefaults" with { type: "ref" };
import { getPrimaryAgent, setPrimaryAgent, getConversationAgentChoices } from "./primaryAgent" with { type: "ref" };
import { startConversation } from "./startConversation" with { type: "ref" };
import { sendConversationMessage } from "./sendMessage" with { type: "ref" };
import { shareConversationFile } from "./shared/shareFileAction" with { type: "ref" };
import { uploadAttachmentApi } from "./attachments/addingDeps" with { type: "ref" };
import { getConversationAttachments, getAttachmentLink, openConversationAttachment } from "./attachments/operations" with { type: "ref" };
import { copyAttachmentTo } from "./attachments/copyOperations" with { type: "ref" };
import { stopConversationTurn } from "./stopTurn" with { type: "ref" };
import { sendWaitingConversationMessageNow, cancelWaitingConversationMessage } from "./waitingMessages" with { type: "ref" };
import { switchConversationAccess } from "./switchAccess" with { type: "ref" };
import { getModelChoices, setConversationModel } from "./modelChoice" with { type: "ref" };
import { setAgentsAnswerOnlyWhenMentioned } from "./answering/settings" with { type: "ref" };
import { getConversationActivity, getOperationResult } from "./work/activity" with { type: "ref" };
import { getAnswerFacts } from "./answerFacts" with { type: "ref" };
import { getReplyVoice, speakAnswer } from "./voice/listen" with { type: "ref" };
import { answerConversationApproval, cancelConversationOperation } from "./work/answerAndStop" with { type: "ref" };
import { getConversationDeletePreview, deleteConversation, archiveConversation } from "./work/deleting" with { type: "ref" };
import { getConversationSegment, summariseConversationNow } from "./long/segmentOperations" with { type: "ref" };
import { getTaskConversation, startTaskConversation, getTaskThreadMarks, markConversationRead } from "./taskThread/operations" with { type: "ref" };
import { renameConversation } from "./rename" with { type: "ref" };
import { setConversationKeep, reopenConversation, getArchivedConversations, searchConversationRuns } from "./archive/operations" with { type: "ref" };
import { getConversationPlaces, addConversationPlace, removeConversationPlace } from "./placesOperations" with { type: "ref" };
import { getConversationMembers, getAddPersonFacts, addConversationMember, setConversationMemberRole, removeConversationMember, leaveConversation } from "./members/operations" with { type: "ref" };
import { getConversationHeader } from "./members/header" with { type: "ref" };
import { getHomeChoices, changeConversationHome } from "./members/homeChange" with { type: "ref" };
import { getConversationParts } from "./parts" with { type: "ref" };
import { answerMemoryNote } from "./memory/memoryNote" with { type: "ref" };
import { getSharePreview, shareConversationMessage } from "./sharing/operations" with { type: "ref" };
import { getArtefactSharePreview, shareConversationArtefact } from "./sharing/artefactOperations" with { type: "ref" };
import { getWayInFacts, answerWayIn, answerAgentJoinRequest } from "./wayIn/operations" with { type: "ref" };
import { getFilesNotice, dismissFilesNotice } from "./filesNotice" with { type: "ref" };
import { findConversationFilesQuery as findConversationFiles } from "./findConversationFiles" with { type: "ref" };
import { listConversationSkillsQuery as listConversationSkills, listStartSkillsQuery as listStartSkills } from "./listConversationSkills" with { type: "ref" };
import { ChatThreadPage } from "./pages/ChatThreadPage" with { type: "ref" };
import { ProjectThreadPage } from "./pages/ProjectThreadPage" with { type: "ref" };
import { VoiceLabPage } from "./voiceClient/lab/VoiceLabPage" with { type: "ref" };
import { VoicePlaygroundPage } from "./voiceClient/playground/VoicePlaygroundPage" with { type: "ref" };

export const conversationsSpec: Spec = [
    route("ChatThreadRoute", "/chat/t/:conversationId", page(ChatThreadPage, { authRequired: true })),
    route("ProjectThreadRoute", "/projects/:key/t/:conversationId", page(ProjectThreadPage, { authRequired: true })),
    route("VoiceLabRoute", "/dev/voice-lab", page(VoiceLabPage, { authRequired: true })),
    route("VoicePlaygroundRoute", "/dev/voice-playground", page(VoicePlaygroundPage, { authRequired: true })),
    query(getConversations, { entities: ["Conversation", "Agent"] }),
    query(getConversation, { entities: ["Conversation", "ConversationMessage", "InferenceTurn", "Agent"] }),
    query(getConversationMessages, { entities: ["ConversationMessage"] }),
    query(getLastWrittenConversation, { entities: ["Conversation", "ConversationMessage"] }),
    // The chat's bar and its Conversations list: every conversation the person can open, with what is going on in it.
    query(getConversationInbox, { entities: ["Conversation", "ConversationMessage", "ConversationReader", "Operation", "Project", "Agent"] }),
    // Every conversation the person is in that worked in a project: a pinned project's list and its Conversations tab.
    query(getProjectConversations, { entities: ["Conversation", "ConversationMessage", "ConversationReader", "Operation", "Project", "Agent"] }),
    // Where Copy to… may copy, for this person in this conversation.
    query(getCopyPlaces, { entities: ["Conversation", "Project"] }),
    // The new-conversation box's With and Where.
    query(getStartDefaults, { entities: ["Conversation", "Project", "Agent"] }),
    query(getPrimaryAgent, { entities: ["UserSettings", "Agent"] }),
    query(getConversationAgentChoices, { entities: ["Agent", "Project", "ProjectAgent"] }),
    action(startConversation, { entities: ["Conversation", "ConversationMessage"] }),
    action(setPrimaryAgent, { entities: ["UserSettings", "Agent"] }),
    action(sendConversationMessage, { entities: ["Conversation", "ConversationMessage", "InferenceTurn", "UserSettings"] }),
    // Deprecated since client protocol 1.4: a photo or file sent as a data URL, kept as the conversation's attachment.
    action(shareConversationFile, { entities: ["Conversation", "ConversationAttachment"] }),
    // A photo or file added to the message box, streamed as the body into hq's conversation store before the message
    // is sent (core's ATTACHMENT_UPLOAD_PATH); its record names it by id.
    api("POST", "/api/conversations/attachments", uploadAttachmentApi, { auth: true, entities: ["Conversation", "ConversationAttachment"] }),
    // Its preflight answered with hq's CORS rule, for a web page on another origin than hq's server (corsOnly).
    apiNamespace("/api/conversations/attachments", { middlewareConfigFn: attachmentUploadCors }),
    // The photos and files a reader sees, from their records, and a link to open or download one through hq's relay.
    query(getConversationAttachments, { entities: ["Conversation", "ConversationAttachment"] }),
    action(getAttachmentLink, { entities: ["Conversation", "ConversationAttachment"] }),
    // An attachment in the file viewer: its facts from the record, and its preview and download links.
    action(openConversationAttachment, { entities: ["Conversation", "ConversationAttachment"] }),
    // Copy to…: a person copies an attachment into a place's files, under rule R3.
    action(copyAttachmentTo, { entities: ["Conversation", "ConversationAttachment", "Project", "Task"] }),
    action(stopConversationTurn, { entities: ["Conversation", "InferenceTurn"] }),
    action(sendWaitingConversationMessageNow, { entities: ["Conversation", "ConversationMessage", "InferenceTurn"] }),
    action(cancelWaitingConversationMessage, { entities: ["Conversation", "ConversationMessage"] }),
    action(switchConversationAccess, { entities: ["Conversation", "ConversationMessage", "InferenceTurn"] }),
    query(getModelChoices, { entities: ["Conversation", "AiProvider", "Org", "Agent", "ModelList", "BillingProfile"] }),
    action(setConversationModel, { entities: ["Conversation", "ConversationMessage"] }),
    // *Agents answer only when mentioned*, an admin's setting.
    action(setAgentsAnswerOnlyWhenMentioned, { entities: ["Conversation"] }),
    query(getConversationActivity, { entities: ["Conversation", "Operation"] }),
    query(getOperationResult, { entities: ["Conversation", "Operation"] }),
    // Under an answer: what it used (its turn's record), and the speaker that reads it aloud in the agent's voice.
    query(getAnswerFacts, { entities: ["Conversation", "InferenceTurn"] }),
    query(getReplyVoice, { entities: ["Conversation", "Agent"] }),
    action(speakAnswer, { entities: ["Conversation", "ConversationMessage"] }),
    action(answerConversationApproval, { entities: ["Conversation", "ConversationMessage", "Operation"] }),
    action(cancelConversationOperation, { entities: ["Conversation", "ConversationMessage", "Operation"] }),
    query(getConversationDeletePreview, { entities: ["Conversation", "Operation"] }),
    action(deleteConversation, { entities: ["Conversation", "Operation", "AgentSession"] }),
    action(archiveConversation, { entities: ["Conversation"] }),
    query(getConversationSegment, { entities: ["Conversation", "ConversationSegment"] }),
    action(summariseConversationNow, { entities: ["Conversation", "ConversationSegment", "ConversationMessage"] }),
    query(getTaskConversation, { entities: ["Conversation", "Task"] }),
    action(startTaskConversation, { entities: ["Conversation", "ConversationMessage", "Task"] }),
    query(getTaskThreadMarks, { entities: ["Conversation", "ConversationReader", "Task"] }),
    action(markConversationRead, { entities: ["Conversation", "ConversationReader"] }),
    action(setConversationKeep, { entities: ["Conversation"] }),
    action(renameConversation, { entities: ["Conversation"] }),
    action(reopenConversation, { entities: ["Conversation"] }),
    query(getArchivedConversations, { entities: ["Conversation", "Agent"] }),
    query(searchConversationRuns, { entities: ["Conversation", "Operation"] }),
    query(getConversationPlaces, { entities: ["Conversation", "ConversationPlace", "Project"] }),
    // A conversation's members and admins (adr-0209).
    query(getConversationMembers, { entities: ["Conversation", "ConversationMember", "User", "Agent"] }),
    query(getConversationParts, { entities: ["Conversation", "ConversationMember", "ConversationChannel", "Project"] }),
    query(getAddPersonFacts, { entities: ["Conversation", "ConversationMember", "ConversationMessage", "Project", "User"] }),
    action(addConversationMember, { entities: ["Conversation", "ConversationMember"] }),
    action(setConversationMemberRole, { entities: ["Conversation", "ConversationMember"] }),
    action(removeConversationMember, { entities: ["Conversation", "ConversationMember"] }),
    action(leaveConversation, { entities: ["Conversation", "ConversationMember"] }),
    query(getConversationHeader, { entities: ["Conversation", "ConversationMember", "User", "Agent", "Project"] }),
    query(getHomeChoices, { entities: ["Conversation", "ConversationMember", "Project"] }),
    // A memory note in the person's Private channel, answered with Use it here or Not now (since client protocol 1.8).
    action(answerMemoryNote, { entities: ["Conversation", "ConversationMessage", "ConversationChannel", "InferenceTurn", "UserSettings"] }),
    // Share: a channel's message into the main conversation, after a preview, under the sharer's name (since client protocol 1.9).
    query(getSharePreview, { entities: ["Conversation", "ConversationMember", "ConversationMessage", "ConversationChannel", "Project", "User"] }),
    action(shareConversationMessage, { entities: ["Conversation", "ConversationMember", "ConversationMessage", "ConversationChannel", "Project", "User", "InferenceTurn"] }),
    // Share for an artefact: every file copied into a snapshot of the main conversation (since client protocol 1.9).
    query(getArtefactSharePreview, { entities: ["Conversation", "ConversationMember", "ConversationArtefact", "ConversationChannel", "Project", "User"] }),
    action(shareConversationArtefact, { entities: ["Conversation", "ConversationMember", "ConversationMessage", "ConversationArtefact", "ConversationChannel", "Project"] }),
    // The way in for an agent not in a project: Add to the project, Ask its admin, Bring another agent in (since client protocol 1.9).
    query(getWayInFacts, { entities: ["Conversation", "ConversationMember", "ConversationMessage", "ConversationChannel", "Project", "ProjectMember"] }),
    action(answerWayIn, { entities: ["Conversation", "ConversationMember", "ConversationMessage", "ConversationChannel", "Project", "ProjectMember", "ProjectAgent", "Notification", "User", "Agent"] }),
    action(answerAgentJoinRequest, { entities: ["Conversation", "ConversationMessage", "ConversationChannel", "Project", "ProjectMember", "ProjectAgent", "Notification"] }),
    // The one-time notice in a project conversation's tray, with Got it (since client protocol 1.9).
    query(getFilesNotice, { entities: ["Conversation", "ConversationMember", "ConversationFilesNoticeSeen", "Project", "Agent"] }),
    action(dismissFilesNotice, { entities: ["Conversation", "ConversationMember", "ConversationFilesNoticeSeen", "Project", "Agent"] }),
    action(changeConversationHome, { entities: ["Conversation", "ConversationMember", "ConversationSegment", "Project"] }),
    action(addConversationPlace, { entities: ["Conversation", "ConversationPlace"] }),
    action(removeConversationPlace, { entities: ["Conversation", "ConversationPlace"] }),
    // The message box's @ picker: the own place's files by name, from its site, after the access check.
    query(findConversationFiles, { entities: ["Conversation", "Project"] }),
    // The message box's / picker: the skills the conversation's agent would have, from hq's records alone.
    query(listConversationSkills, { entities: ["Conversation", "Asset", "PlaceSkill", "Project"] }),
    query(listStartSkills, { entities: ["Agent", "Asset", "PlaceSkill", "Project"] }),
];
