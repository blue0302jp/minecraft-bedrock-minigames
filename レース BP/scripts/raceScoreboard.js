import { system, world } from "@minecraft/server";
import { overworld } from "./main";
import { getPlayerRank } from "./rankHandler";

export const RACE_SCOREBOARD_NAME = "minerace_rank";

export function setScoreboardPlayerRank(player, rank) {
    player.runCommand(`scoreboard players set @s ${RACE_SCOREBOARD_NAME} ${rank}`);
}


export function updateScoreboardPlayersRank(racePlayers) {
    for (const player of racePlayers) {
        if (player.hasTag("goal")) continue;
        const rank = getPlayerRank(player);
        setScoreboardPlayerRank(player, rank);
    }
}

export function initializeRaceScoreboard() {
    if (world.scoreboard.getObjective(RACE_SCOREBOARD_NAME)) {
        overworld.runCommand("scoreboard objectives remove minerace_rank");
    }
    overworld.runCommand("scoreboard objectives add minerace_rank dummy §4§lレース順位");
}