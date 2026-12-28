import { action, api, query, type Spec } from "@wasp.sh/spec";
import {
  copyArtefactToProject, deletePlaceArtefact, getPlaceArtefact, getPlaceArtefacts, getStatusUpdate, openPlaceArtefact, restorePlaceArtefact,
} from "./operations" with { type: "ref" };
import { getStatusRoutine, turnOnStatusRoutine } from "./statusRoutine" with { type: "ref" };
import { artefactUploadApi, rawUploadBody } from "./uploadRoute" with { type: "ref" };

// A project's own artefacts, and the status updates of projects and people.
export const placeArtefactsSpec: Spec = [
  query(getPlaceArtefacts, { entities: ["PlaceArtefact", "Project"] }),
  query(getPlaceArtefact, { entities: ["PlaceArtefact", "Project"] }),
  query(getStatusUpdate, { entities: ["PlaceArtefact", "Project"] }),
  query(getStatusRoutine, { entities: ["Routine", "RoutineRun", "ProjectAgent", "Agent", "Project"] }),
  action(turnOnStatusRoutine, { entities: ["Routine"] }),
  action(openPlaceArtefact, { entities: ["Relay", "FileOpened"] }),
  action(deletePlaceArtefact, { entities: ["PlaceArtefact"] }),
  action(restorePlaceArtefact, { entities: ["PlaceArtefact"] }),
  action(copyArtefactToProject, { entities: ["PlaceArtefact"] }),
  // One file of an artefact a person's connection is about to publish; its bearer is the upload's own token (uploads.ts).
  api("POST", "/api/artefacts/upload", artefactUploadApi, { auth: false, middlewareConfigFn: rawUploadBody }),
];
