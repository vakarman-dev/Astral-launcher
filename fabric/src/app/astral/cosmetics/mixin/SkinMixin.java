package app.astral.cosmetics.mixin;

import app.astral.cosmetics.Loadout;
import net.minecraft.class_2960;
import net.minecraft.class_310;
import net.minecraft.class_742;
import net.minecraft.class_8685;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Intermediary 1.21.4, AbstractClientPlayerEntity.getSkinTextures.
 * Never writes a GameProfile, session property, skin URL or network packet. */
@Mixin(value = class_742.class, remap = false)
abstract class SkinMixin {
    @Unique private class_8685 astral$previous;
    @Unique private class_8685 astral$view;

    @Inject(method = "method_52814", at = @At("RETURN"), cancellable = true)
    private void astral$localView(CallbackInfoReturnable<class_8685> result) {
        if ((Object) this != class_310.method_1551().field_1724) return;
        var local = Loadout.ACTIVE;
        if (!local.skin() && !local.cape()) return;
        var original = result.getReturnValue();
        if (original == null) return;
        if (original != astral$previous) {
            var model = local.slim() ? class_8685.class_7920.field_41122 : class_8685.class_7920.field_41123;
            astral$view = new class_8685(
                local.skin() ? class_2960.method_60655("astral_cosmetics", "textures/skin.png") : original.comp_1626(),
                local.skin() ? null : original.comp_1911(),
                local.cape() ? class_2960.method_60655("astral_cosmetics", "textures/cape.png") : original.comp_1627(),
                original.comp_1628(), local.skin() ? model : original.comp_1629(), false);
            astral$previous = original;
        }
        result.setReturnValue(astral$view);
    }
}
