import { system } from "@minecraft/server";

const horizontalPower = 1.0;
const verticalPower = 0.95;
const miniPowerModifier = 0.75;

const bigKnockbackHorizontalPower = 2.4;
const bigKnockbackVerticalPower = 0.35;

// ノックバック共通のクールダウン時間（秒）
const knockbackCooldown = 0.10;

// 移動方向を判定するための最低水平速度
const minHorizontalSpeed = 0.01;

// プレイヤーごとのクールダウン終了tickを管理
const knockbackCooldownMap = new Map();

export function knockbackHandler(player) {
    applyPlayerImpulse(
        player,
        horizontalPower,
        verticalPower
    );
}

export function miniKnockbackHandler(player) {
    applyPlayerImpulse(
        player,
        horizontalPower * miniPowerModifier,
        verticalPower * miniPowerModifier * 1.05
    );
}

export function bigKnockbackHandler(player) {
    applyPlayerImpulse(
        player,
        bigKnockbackHorizontalPower,
        bigKnockbackVerticalPower
    );
}

// applyImpulseを使用した共通ノックバック処理
function applyPlayerImpulse(player, horizontalStrength, verticalStrength) {
    try {
        const playerId = player.id;
        const currentTick = system.currentTick;

        // クールダウン中か確認
        const cooldownEndTick = knockbackCooldownMap.get(playerId);

        if (
            cooldownEndTick !== undefined &&
            currentTick < cooldownEndTick
        ) {
            return;
        }

        // 現在の移動速度を取得
        const velocity = player.getVelocity();

        // 水平方向の移動速度の大きさ
        // 縦方向（y）は考慮しない
        const horizontalSpeed = Math.hypot(
            velocity.x,
            velocity.z
        );

        let x;
        let z;

        if (horizontalSpeed >= minHorizontalSpeed) {
            // 水平移動方向を正規化
            x = velocity.x / horizontalSpeed;
            z = velocity.z / horizontalSpeed;

        } else {
            // ほぼ停止している場合は視点方向を使用
            const yaw = player.getRotation().y * Math.PI / 180;

            x = -Math.sin(yaw);
            z = Math.cos(yaw);
        }

        // 現在の速度をリセット
        player.clearVelocity();

        // 水平移動方向にノックバック
        player.applyImpulse({
            x: x * horizontalStrength,
            y: verticalStrength,
            z: z * horizontalStrength
        });

        // クールダウン開始
        const endTick =
            currentTick + Math.ceil(knockbackCooldown * 20);

        knockbackCooldownMap.set(playerId, endTick);

        // クールダウン終了後にMapから削除
        system.runTimeout(() => {
            // 新しいクールダウンを誤って削除しないように確認
            if (knockbackCooldownMap.get(playerId) === endTick) {
                knockbackCooldownMap.delete(playerId);
            }
        }, Math.ceil(knockbackCooldown * 20));

        addLandingBoost(player);

    } catch (error) {
        player.sendMessage(
            `§c[Impulse Error] ${error?.message ?? error}`
        );
    }
}

function addLandingBoost(player) {
    player.addTag("prepareLandingBoost");
}