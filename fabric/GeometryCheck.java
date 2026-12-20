import app.astral.cosmetics.Loadout;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import org.joml.Vector3f;

/** Exercise the mod's actual JSON reader and mesh builder. No Minecraft session. */
public final class GeometryCheck {
    private static Method accessor(Class<?> type, String field) throws ReflectiveOperationException {
        var method = type.getDeclaredMethod(field);
        method.setAccessible(true);
        return method;
    }

    private static void require(boolean valid, String reason) {
        if (!valid) throw new AssertionError(reason);
    }

    public static void main(String[] args) throws Exception {
        var active = Loadout.ACTIVE;
        require(active.skin() || active.cape() || !active.groups().isEmpty(), "empty snapshot");
        var type = Class.forName("app.astral.cosmetics.Layer");
        var vertex = Class.forName("app.astral.cosmetics.Layer$Vertex");
        var point = accessor(vertex, "point");
        var normal = accessor(vertex, "normal");
        var coordU = accessor(vertex, "u");
        var coordV = accessor(vertex, "v");
        var bake = type.getDeclaredMethod("bake", Loadout.Group.class, Loadout.Cuboid.class, List.class);
        bake.setAccessible(true);
        int parts = 0;
        for (var group : active.groups()) {
            require(!group.parts().isEmpty(), "empty group");
            for (var part : group.parts()) {
                var out = new ArrayList<Object>();
                bake.invoke(null, group, part, out);
                require(out.size() == 24, "six quads required");
                for (Object item : out) {
                    var p = (Vector3f) point.invoke(item);
                    var n = (Vector3f) normal.invoke(item);
                    require(p.isFinite() && n.isFinite(), "non-finite vertex");
                    require(Math.abs(n.lengthSquared() - 1) < 0.0001, "invalid normal");
                    float u = (float) coordU.invoke(item), v = (float) coordV.invoke(item);
                    require(u >= 0 && u <= 1 && v >= 0 && v <= 1, "invalid UV");
                }
                parts++;
            }
        }
        System.out.println("PASS · wardrobe decoded and " + parts + " cuboids baked · " + (parts * 24) + " vertices");
    }
}
