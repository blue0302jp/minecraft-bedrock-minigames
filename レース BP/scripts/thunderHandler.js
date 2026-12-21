import { world, system } from "@minecraft/server";
import { getPlayerRank, getPlayersRank } from "./rankHandler";
import { slipHandle, slipInvincibleTime } from "./playerSlipHandler";
import { raceObstructCauses } from "./raceCauseList";
import { setThunderMap } from "./itemUsedList";
import { itemLostHandle } from "./playerLostItemHandler";
import { getMap } from "./mapFunctions";

export const thunderSpeedModifier = 0.60;

const thunderDurations = [10, 8, 7, 6, 5.5, 5, 4.5, 3.5, 2.5, 2, 1.5, 1];
const restoreRetryInterval = 20; // 1秒
const maxRestoreRetries = 5;

// player.id をキーにし、解除タイマーを管理する
const playerThunderTimers = new Map();


// 処理ごとにエラーを記録し、後続処理の実行を妨げない
function tryThunderStep(playerId, label, action) {
    try {
        action();
        return true;
    } catch (error) {
        console.warn(`[Thunder] ${playerId} ${label}: ${error}`);
        return false;
    }
}


export function thunderHandle(activatedPlayer) {
    const racePlayers = getPlayersRank();
    const map = getMap();

    setThunderMap(map);

    racePlayers.forEach(player => {

        // 使用者本人には適用しない
        if (player.id === activatedPlayer.id) return;

        tryThunderStep(player.id, "サンダー適用", () => {

            if (player.hasTag("goal")) return;

            tryThunderStep(player.id, "スリップ", () => {
                slipHandle(
                    player,
                    activatedPlayer,
                    raceObstructCauses.thunder
                );
            });

            effectThunder(player);
        });
    });
}


// 解除時間をtick単位で取得する
function getThunderDurationTicks(player) {
    let rank;

    try {
        rank = getPlayerRank(player);
    } catch (error) {
        console.warn(`[Thunder] ${player.id} 順位取得: ${error}`);
    }

    // 順位不明時は最短のちび時間を使用する
    if (!Number.isInteger(rank) || rank < 1) {
        console.warn(`[Thunder] ${player.id} 不正な順位: ${rank}`);
        rank = thunderDurations.length;
    }

    rank = Math.min(rank, thunderDurations.length);

    const slipTime =
        Number.isFinite(slipInvincibleTime) &&
        slipInvincibleTime >= 0
            ? slipInvincibleTime
            : 0;

    return Math.max(
        1,
        Math.ceil(20 * (thunderDurations[rank - 1] + slipTime))
    );
}


function effectThunder(player) {
    const playerId = player.id;

    tryThunderStep(playerId, "雷の召喚", () => {
        player.runCommand("summon lightning_bolt ~ ~ ~");
    });

    if (player.hasTag("star") || player.hasTag("killer")) return;

    const durationTicks = getThunderDurationTicks(player);

    const oldState = playerThunderTimers.get(playerId);

    const state = {
        timer: undefined,
        retries: 0,
        humanRestored: false
    };

    // ちび状態へ変更する前に解除処理を予約する
    // 新しい予約が成功してから古いタイマーを取り消す
    state.timer = system.runTimeout(() => {
        restoreThunder(playerId, state);
    }, durationTicks);

    playerThunderTimers.set(playerId, state);

    if (oldState !== undefined) {
        system.clearRun(oldState.timer);
    }

    // 再被弾時も状態を確認し、
    // 解除途中だった場合は再適用する
    if (
        !oldState ||
        oldState.retries > 0 ||
        !player.hasTag("thunder")
    ) {

        tryThunderStep(playerId, "thunderタグ追加", () => {
            player.addTag("thunder");
        });

        tryThunderStep(playerId, "ちび状態への変更", () => {
            player.runCommand(
                "event entity @s minerace:change_thunder"
            );
        });

        tryThunderStep(playerId, "ジャンプ禁止", () => {
            player.runCommand(
                "inputpermission set @s jump disabled"
            );
        });

        tryThunderStep(playerId, "移動禁止", () => {
            player.runCommand(
                "inputpermission set @s movement disabled"
            );
        });
    }

    // 再被弾時もアイテムを消失させる
    tryThunderStep(playerId, "アイテム消失", () => {
        itemLostHandle(player);
    });
}


// ちび状態の解除処理
function restoreThunder(playerId, state) {

    // 更新済みのタイマーからは解除しない
    if (playerThunderTimers.get(playerId) !== state) return;

    let restored = false;

    try {

        // 現在オンラインのPlayerオブジェクトを取得する
        const player = world.getPlayers().find(
            p => p.id === playerId
        );

        if (player) {

            // まだ通常サイズに復帰していない場合
            if (!state.humanRestored) {

                state.humanRestored = tryThunderStep(
                    playerId,
                    "通常サイズへの復帰",
                    () => {

                        const result = player.runCommand(
                            "event entity @s minerace:change_human"
                        );

                        if (result.successCount === 0) {
                            throw new Error(
                                "change_human の成功件数が0です"
                            );
                        }
                    }
                );
            }

            // サイズ復帰に失敗しても操作制限の解除は試みる
            const jumpRestored = tryThunderStep(
                playerId,
                "ジャンプ許可",
                () => {
                    player.runCommand(
                        "inputpermission set @s jump enabled"
                    );
                }
            );

            const movementRestored = tryThunderStep(
                playerId,
                "移動許可",
                () => {
                    player.runCommand(
                        "inputpermission set @s movement enabled"
                    );
                }
            );

            // 通常サイズに復帰できた場合のみタグを削除
            const tagRemoved =
                state.humanRestored &&
                tryThunderStep(
                    playerId,
                    "thunderタグ削除",
                    () => {
                        player.removeTag("thunder");
                    }
                );

            restored =
                state.humanRestored &&
                jumpRestored &&
                movementRestored &&
                tagRemoved;
        }

    } catch (error) {
        console.warn(
            `[Thunder] ${playerId} 解除処理: ${error}`
        );
    }

    // すべての解除処理に成功した場合
    if (restored) {
        playerThunderTimers.delete(playerId);
        return;
    }

    // 一時的なエラーや短時間の切断に備えて
    // 最大5回再試行する
    if (state.retries < maxRestoreRetries) {

        state.retries++;

        state.timer = system.runTimeout(() => {
            restoreThunder(playerId, state);
        }, restoreRetryInterval);

    } else {

        playerThunderTimers.delete(playerId);

        console.warn(
            `[Thunder] ${playerId} 解除失敗: 再試行上限に到達`
        );
    }
}