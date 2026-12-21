import { system } from "@minecraft/server";
import { subtractCoin } from "./coinHandler";
import { sendObstructMessage } from "./raceMessages";
import {
    startObstructionCamera,
    stopObstructionCamera,
    runObstructStep
} from "./playerObstructCamera";

export const slipInvincibleTime = 1.6; // sec

const removeCoinNum = 3;

// プレイヤーごとのスリップ解除タイマー
const slipTimers = new Map();

// スリップからスタンへ切り替える際に使用
export function cancelSlipForStun(player) {
    const timer = slipTimers.get(player.id);

    if (timer === undefined) return;

    system.clearRun(timer);
    slipTimers.delete(player.id);

    // カメラは解除せずスタン側へ引き継ぐ
    // 移動禁止と無敵状態もスタン側へ引き継ぐ
}

export function slipHandle(slippedPlayer, attackedPlayer, cause) {
    if (
        slippedPlayer.hasTag("invincible") ||
        slippedPlayer.hasTag("star")
    ) return;

    const playerId = slippedPlayer.id;

    slippedPlayer.addTag("invincible");

    // スリップ解除タイマー
    const timer = system.runTimeout(() => {

        if (slipTimers.get(playerId) !== timer) return;

        slipTimers.delete(playerId);

        // スタン中はスタン側に解除を任せる
        if (slippedPlayer.hasTag("stunned")) return;

        stopObstructionCamera(slippedPlayer);

        runObstructStep("slip movement enabled", () => {
            slippedPlayer.runCommand(
                "inputpermission set @s movement enabled"
            );
        });

        runObstructStep("slip invincible removed", () => {
            slippedPlayer.removeTag("invincible");
        });

    }, Math.max(1, Math.ceil(20 * slipInvincibleTime)));

    slipTimers.set(playerId, timer);

    // 移動操作を禁止
    runObstructStep("slip movement disabled", () => {
        slippedPlayer.runCommand(
            "inputpermission set @s movement disabled"
        );
    });

    // スリップアニメーションを再生
    const animationPlayed = runObstructStep("slip animation", () => {
        slippedPlayer.playAnimation(
            "animation.minerace.player.slip_full_body"
        );
    });

    // アニメーション中だけ三人称後方視点に変更
    if (animationPlayed) {
        runObstructStep("slip camera", () => {
            startObstructionCamera(slippedPlayer);
        });
    }

    // コイン減少
    runObstructStep("slip coin", () => {
        subtractCoin(slippedPlayer, removeCoinNum);
    });

    // メッセージ表示
    runObstructStep("slip message", () => {
        sendObstructMessage(
            slippedPlayer,
            attackedPlayer,
            cause,
            "slip"
        );
    });
}