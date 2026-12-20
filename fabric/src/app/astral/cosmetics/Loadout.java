package app.astral.cosmetics;

import com.google.gson.Gson;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

/** Data-only snapshot sealed into the local instance jar at export time. */
public record Loadout(boolean skin, boolean slim, boolean cape, List<Group> groups) {
    public record Group(String anchor, String texture, float[] position, float[] rotation,
                        float[] scale, List<Cuboid> parts) {}
    public record Cuboid(float[] center, float[] size, float[] rotation, int rgb, float[] uv) {}
    public static final Loadout ACTIVE = read();

    private static Loadout read() {
        try (InputStream stream = Loadout.class.getResourceAsStream("/astral-loadout.json")) {
            if (stream != null) {
                byte[] data = stream.readNBytes(524289);
                if (data.length <= 524288) {
                    var value = new Gson().fromJson(new String(data, StandardCharsets.UTF_8), Loadout.class);
                    if (value != null && value.groups() != null && value.groups().size() <= 6) {
                        for (var group : value.groups()) {
                            if (!List.of("body", "head").contains(group.anchor()) ||
                                    !group.texture().matches("white|layer[0-5]") ||
                                    group.parts().size() > 96 ||
                                    !finite(group.position(), 3) || !finite(group.rotation(), 3) ||
                                    !finite(group.scale(), 3)) {
                                throw new IllegalArgumentException();
                            }
                            for (var p : group.parts()) {
                                if (!finite(p.center(), 3) || !finite(p.size(), 3)
                                        || !finite(p.rotation(), 3) || !finite(p.uv(), 4)) {
                                    throw new IllegalArgumentException();
                                }
                            }
                        }
                        return value;
                    }
                }
            }
        } catch (Exception ignored) {
            System.err.println("[ASTRAL] Invalid wardrobe. Using original Minecraft appearance.");
        }
        return new Loadout(false, false, false, List.of());
    }

    private static boolean finite(float[] values, int n) {
        if (values == null || values.length != n) return false;
        for (float f : values) if (!Float.isFinite(f) || Math.abs(f) > 360) return false;
        return true;
    }
}
