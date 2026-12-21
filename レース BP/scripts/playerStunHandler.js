import { system } from "@minecraft/server";
import { subtractCoin } from "./coinHandler";
import { sendObstructMessage } from "./raceMessages";
import { raceObstructCauses } from "./raceCauseList";
import { itemLostHandle } from "./playerLostItemHandler";
import { cancelSlipForStun } from "./playerSlipHandler";
import {
    startObstructionCamera,
    stopObstructionCamera,
    runObstructStep
} from "./playerObstructCamera";

const stunInvincibleTime = 3.8; // sec
const removeCoinNum = 3;

// 真上への打ち上げの強さ
const stunVerticalPower = 1.3;

export function stunHandle(stunnedPlayer, attackedPlayer, cause) {
    if (cause == raceObstructCauses.spiny_shell) {
        if (
            stunnedPlayer.hasTag("star") ||
            stunnedPlayer.hasTag("stunned") ||
            stunnedPlayer.hasTag("killer")
        ) return;
    } else {
        if (
            stunnedPlayer.hasTag("invincible") ||
            stunnedPlayer.hasTag("star") ||
            stunnedPlayer.hasTag("killer")
        ) return;
    }

    stunnedPlayer.addTag("stunned");
    stunnedPlayer.addTag("invincible");

    // スタン解除タイマー
    system.runTimeout(() => {

        stopObstructionCamera(stunnedPlayer);

        runObstructStep("stun movement enabled", () => {
            stunnedPlayer.runCommand(
                "inputpermission set @s movement enabled"
            );
        });

        runObstructStep("stun invincible removed", () => {
            stunnedPlayer.removeTag("invincible");
        });

        runObstructStep("stun removed", () => {
            stunnedPlayer.removeTag("stunned");
        });

    }, Math.max(1, Math.ceil(20 * stunInvincibleTime)));

    // スリップ中の場合は解除タイマーを停止
    cancelSlipForStun(stunnedPlayer);

    // 青甲羅の場合はアイテムを消失
    if (cause == raceObstructCauses.spiny_shell) {
        runObstructStep("stun item lost", () => {
            itemLostHandle(stunnedPlayer);
        });
    }

    // 移動操作を禁止
    runObstructStep("stun movement disabled", () => {
        stunnedPlayer.runCommand(
            "inputpermission set @s movement disabled"
        );
    });

    // 現在の移動速度をリセット
    runObstructStep("stun clear velocity", () => {
        stunnedPlayer.clearVelocity();
    });

    // プレイヤーを真上に打ち上げる
    runObstructStep("stun impulse", () => {
        stunnedPlayer.applyImpulse({
            x: 0,
            y: stunVerticalPower,
            z: 0
        });
    });

    // 宙返りアニメーションを再生
    const animationPlayed = runObstructStep("stun animation", () => {
        stunnedPlayer.playAnimation(
            "animation.minerace.player.stun_full_body"
        );
    });

    // アニメーション中だけ三人称後方視点に変更
    if (animationPlayed) {
        runObstructStep("stun camera", () => {
            startObstructionCamera(stunnedPlayer);
        });
    }

    // コイン減少
    runObstructStep("stun coin", () => {
        subtractCoin(stunnedPlayer, removeCoinNum);
    });

    // メッセージ表示
    runObstructStep("stun message", () => {
        sendObstructMessage(
            stunnedPlayer,
            attackedPlayer,
            cause,
            "stun"
        );
    });
}