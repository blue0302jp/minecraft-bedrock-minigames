import { system, world } from "@minecraft/server";

// アニメーション時間
const animationDuration = 1.0; // sec

// 復旧処理の実行間隔
const recoveryInterval = 5; // tick

// カメラ・視点操作の管理用タグ
const cameraTag = "minerace_obstruction_camera";

const cameraStates = new Map();

export function runObstructStep(label, action) {
    try {
        action();
        return true;
    } catch (error) {
        console.warn(`[Obstruct] ${label}: ${error}`);
        return false;
    }
}

// コマンドの実行結果を確認
function runCheckedCommand(player, command) {
    const result = player.runCommand(command);

    if (result.successCount === 0) {
        throw new Error(`Command failed: ${command}`);
    }
}

// タイマーを停止
function clearTimer(state) {
    if (state && state.timer !== undefined) {
        system.clearRun(state.timer);
        state.timer = undefined;
    }
}

// 一時的に三人称後方視点に変更し、
// マウスやスティックによる視点操作を禁止
export function startObstructionCamera(player) {
    const id = player.id;
    const oldState = cameraStates.get(id);
    const now = system.currentTick;

    // スクリプト再読み込み時にも復旧できるよう、
    // カメラ変更前に管理用タグを追加
    if (!player.hasTag(cameraTag)) {
        player.addTag(cameraTag);

        if (!player.hasTag(cameraTag)) return;
    }

    const state = {
        endTick: now + Math.max(
            1,
            Math.ceil(animationDuration * 20)
        ),
        timer: undefined,

        // カメラ解除と視点操作解除を個別に管理
        cameraCleared: false,
        cameraInputEnabled: false,

        failures: 0
    };

    cameraStates.set(id, state);
    clearTimer(oldState);

    // カメラ解除タイマーを先に登録
    // 登録に失敗しても監視処理によって復旧する
    runObstructStep("camera timer", () => {
        state.timer = system.runTimeout(() => {
            // 古いタイマーによる解除を防止
            if (cameraStates.get(id) !== state) return;

            const current = world.getAllPlayers().find(
                p => p.id === id
            );

            if (current) {
                stopObstructionCamera(current);
            }

        }, Math.max(
            1,
            state.endTick - system.currentTick
        ));
    });

    // 既に演出中なら後方視点を維持
    if (
        !oldState ||
        oldState.cameraCleared ||
        oldState.endTick <= now
    ) {
        const cameraSuccess = runObstructStep(
            "camera set",
            () => {
                player.camera.setCamera(
                    "minecraft:third_person"
                );
            }
        );

        if (!cameraSuccess) {
            stopObstructionCamera(player);
            return;
        }
    }

    // 視点操作を無効にする
    const inputSuccess = runObstructStep(
        "camera input disabled",
        () => {
            runCheckedCommand(
                player,
                "inputpermission set @s camera disabled"
            );
        }
    );

    // 視点操作の禁止に失敗した場合も安全に解除
    if (!inputSuccess) {
        stopObstructionCamera(player);
    }
}


// 通常視点に戻し、視点操作を許可する
export function stopObstructionCamera(player) {
    const id = player.id;
    let state = cameraStates.get(id);

    // Mapが消失していてもタグから復旧
    if (!state) {
        if (!player.hasTag(cameraTag)) return;

        state = {
            endTick: system.currentTick,
            timer: undefined,
            cameraCleared: false,
            cameraInputEnabled: false,
            failures: 0
        };

        cameraStates.set(id, state);
    }

    state.endTick = system.currentTick;

    clearTimer(state);

    // 強制カメラを解除
    if (!state.cameraCleared) {
        try {
            try {
                player.camera.clear();

            } catch (apiError) {
                // APIが失敗した場合はコマンドで解除
                runCheckedCommand(
                    player,
                    "camera @s clear"
                );
            }

            state.cameraCleared = true;

        } catch (error) {
            logRecoveryError(
                state,
                id,
                "camera clear",
                error
            );
        }
    }

    // マウス・スティック操作を許可
    // カメラ解除に失敗していても独立して実行
    if (!state.cameraInputEnabled) {
        try {
            runCheckedCommand(
                player,
                "inputpermission set @s camera enabled"
            );

            state.cameraInputEnabled = true;

        } catch (error) {
            logRecoveryError(
                state,
                id,
                "camera input enabled",
                error
            );
        }
    }

    // 両方成功した場合のみ管理情報を削除
    if (
        state.cameraCleared &&
        state.cameraInputEnabled
    ) {
        try {
            player.removeTag(cameraTag);

            if (player.hasTag(cameraTag)) {
                throw new Error(
                    "camera tag could not be removed"
                );
            }

            cameraStates.delete(id);

        } catch (error) {
            logRecoveryError(
                state,
                id,
                "camera tag removal",
                error
            );
        }
    }
}


// 復旧失敗時のログ
function logRecoveryError(state, id, label, error) {
    state.failures++;

    // ログが大量に出力されることを防止
    if (
        state.failures === 1 ||
        state.failures % 20 === 0
    ) {
        console.warn(
            `[Obstruct Camera Recovery] ${id} ${label}: ${error}`
        );
    }
}


// カメラ・視点操作の解除忘れを監視
system.runInterval(() => {
    for (const player of world.getAllPlayers()) {

        runObstructStep("camera watchdog", () => {
            const state = cameraStates.get(player.id);

            if (state) {
                // アニメーション終了後に解除を再試行
                if (system.currentTick >= state.endTick) {
                    stopObstructionCamera(player);
                }

            } else if (player.hasTag(cameraTag)) {
                // スクリプト再読み込みなどで
                // Mapが消失していた場合の復旧
                stopObstructionCamera(player);
            }
        });
    }

}, recoveryInterval);


// リスポーン・再参加時の復旧
world.afterEvents.playerSpawn.subscribe(({ player }) => {
    runObstructStep("camera spawn recovery", () => {
        stopObstructionCamera(player);
    });
});


// 切断したプレイヤーのタイマーを破棄
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    clearTimer(cameraStates.get(playerId));
    cameraStates.delete(playerId);
});