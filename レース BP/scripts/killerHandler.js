import { system, world } from "@minecraft/server";
import { getScore } from "./scoreboard";
import { getPlayerRank } from "./rankHandler";
import {entityHandle} from "./entityRouteHandler";
import { RACE_ENDER_DRAGON_ID } from "./mineraceIds";

const maxKillerSpeed = 0.88;
const killerDuration = 8;//sec
const killerIntervals = new Map();

export function killerHandle(player) {
  entityHandle(player, RACE_ENDER_DRAGON_ID, getPlayerRank(player), maxKillerSpeed, killerDuration);
}
