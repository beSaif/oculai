import type { Messages } from "./types";
import shell from "./shell";
import common from "./common";
import inbox from "./inbox";
import invoice from "./invoice";
import payplan from "./payplan";
import vendors from "./vendors";
import audit from "./audit";
import accuracy from "./accuracy";
import settings from "./settings";
import assistant from "./assistant";
import tour from "./tour";
import upload from "./upload";

/**
 * One table per area of the app, so that people working on different screens do not edit the
 * same file. Each maps the English source string to its German and French text.
 */
const AREAS: Messages[] = [shell, common, inbox, invoice, payplan, vendors, audit, accuracy, settings, assistant, tour, upload];

export const MESSAGES: Record<"de" | "fr", Record<string, string>> = {
  de: Object.assign({}, ...AREAS.map((a) => a.de)),
  fr: Object.assign({}, ...AREAS.map((a) => a.fr)),
};
