package app.astral.cosmetics.mixin;

import app.astral.cosmetics.Layer;
import app.astral.cosmetics.Loadout;
import net.minecraft.class_1007;
import net.minecraft.class_10055;
import net.minecraft.class_5617;
import net.minecraft.class_591;
import net.minecraft.class_742;
import net.minecraft.class_922;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Add a normal feature to both the Classic and Slim player renderer. */
@Mixin(value = class_1007.class, remap = false)
abstract class LayersMixin extends class_922<class_742, class_10055, class_591> {
    protected LayersMixin(class_5617.class_5618 context, class_591 model, float shadow) {
        super(context, model, shadow);
    }

    @Inject(method = "<init>", at = @At("RETURN"))
    private void astral$create(class_5617.class_5618 ctx, boolean thin, CallbackInfo callback) {
        if (!Loadout.ACTIVE.groups().isEmpty()) this.method_4046(new Layer(this));
    }
}
