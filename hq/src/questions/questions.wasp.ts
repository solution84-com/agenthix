import { action, query, type Spec } from "@wasp.sh/spec";
import { answerQuestion, dismissQuestion, getMyQuestions, getProjectQuestions, getQuestion, getTaskQuestions, questionNotForMe, reopenMyQuestion } from "./operations" with { type: "ref" };

// What an agent outside Agenthix asks a person through a connection, and their answer.
export const questionsSpec: Spec = [
  query(getMyQuestions, { entities: ["Question"] }),
  query(getQuestion, { entities: ["Question"] }),
  query(getProjectQuestions, { entities: ["Question"] }),
  query(getTaskQuestions, { entities: ["Question"] }),
  action(answerQuestion, { entities: ["Question"] }),
  action(dismissQuestion, { entities: ["Question"] }),
  action(questionNotForMe, { entities: ["Question"] }),
  action(reopenMyQuestion, { entities: ["Question"] }),
];
