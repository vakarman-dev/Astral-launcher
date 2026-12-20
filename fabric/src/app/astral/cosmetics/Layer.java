package app.astral.cosmetics;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.class_10055;
import net.minecraft.class_1921;
import net.minecraft.class_2960;
import net.minecraft.class_310;
import net.minecraft.class_3883;
import net.minecraft.class_3887;
import net.minecraft.class_4587;
import net.minecraft.class_4588;
import net.minecraft.class_4597;
import net.minecraft.class_4608;
import net.minecraft.class_591;
import org.joml.Quaternionf;
import org.joml.Vector3f;

/** Player feature renderer, Fabric intermediary 1.21.4. Bake vertices once per renderer.
 * Studio +Z points towards the viewer. Minecraft local model +Z points backwards. */
public final class Layer extends class_3887<class_10055, class_591> {
    private static final int[][] FACES = {
        {0, 4, 6, 2}, {4, 5, 7, 6}, {5, 1, 3, 7},
        {1, 0, 2, 3}, {0, 1, 5, 4}, {6, 7, 3, 2}
    };
    private static final int[][] NORMALS = {
        {-1, 0, 0}, {0, 0, 1}, {1, 0, 0}, {0, 0, -1}, {0, -1, 0}, {0, 1, 0}
    };

    private record Vertex(Vector3f point, Vector3f normal, int color, float u, float v) {
        void emit(class_4588 out, class_4587.class_4665 pose, int light) {
            out.method_56824(pose, point.x, point.y, -point.z)
                .method_39415(color).method_22913(u, v)
                .method_22922(class_4608.field_21444).method_60803(light)
                .method_60831(pose, normal.x, normal.y, -normal.z);
        }
    }

    private record Mesh(boolean head, class_2960 texture, Vertex[] vertices) {}
    private final List<Mesh> meshes = new ArrayList<>();

    public Layer(class_3883<class_10055, class_591> context) {
        super(context);
        for (var group : Loadout.ACTIVE.groups()) {
            var solid = new ArrayList<Vertex>();
            var textured = new ArrayList<Vertex>();
            for (var box : group.parts()) {
                bake(group, box, box.uv()[2] > 0 ? textured : solid);
            }
            addMesh(group, "white", solid);
            addMesh(group, group.texture(), textured);
        }
    }

    private void addMesh(Loadout.Group group, String name, List<Vertex> vertices) {
        if (vertices.isEmpty()) return;
        var id = class_2960.method_60655("astral_cosmetics", "textures/" + name + ".png");
        meshes.add(new Mesh(group.anchor().equals("head"), id, vertices.toArray(Vertex[]::new)));
    }

    private static Quaternionf rotation(float[] degrees) {
        float rad = (float) Math.PI / 180;
        return new Quaternionf().rotationXYZ(degrees[0] * rad, degrees[1] * rad, degrees[2] * rad);
    }

    private static void bake(Loadout.Group g, Loadout.Cuboid p, List<Vertex> out) {
        Vector3f[] points = new Vector3f[8];
        var part = rotation(p.rotation());
        var root = rotation(g.rotation());
        var origin = new Vector3f(g.position()).add(0, g.anchor().equals("head") ? -4 : 6, 0);
        var scale = new Vector3f(g.scale());
        var center = new Vector3f(p.center());
        var size = new Vector3f(p.size()).mul(.5f);
        for (int i = 0; i < 8; i++) {
            points[i] = new Vector3f((i & 1) == 0 ? -1 : 1, (i & 2) == 0 ? -1 : 1, (i & 4) == 0 ? -1 : 1)
                    .mul(size).rotate(part).add(center).mul(scale).rotate(root).add(origin).div(16f);
        }
        var uv = p.uv();
        for (int f = 0; f < FACES.length; f++) {
            int[] n = NORMALS[f];
            Vector3f normal = new Vector3f(n[0], n[1], n[2]).rotate(part).div(scale).rotate(root).normalize();
            for (int j = 0; j < 4; j++) {
                float u = uv[0] + (j == 1 || j == 2 ? uv[2] : 0);
                float v = uv[1] + (j >= 2 ? uv[3] : 0);
                out.add(new Vertex(points[FACES[f][j]], normal, 0xff000000 | p.rgb(), u, v));
            }
        }
    }

    /** FeatureRenderer.render, called with the animated model's local transform. */
    @Override public void method_4199(class_4587 stack, class_4597 buffers, int light,
                                     class_10055 state, float yaw, float pitch) {
        var local = class_310.method_1551().field_1724;
        if (local == null || state.field_53528 != local.method_5628() ||
            state.field_53333 || state.field_53542) return;
        var model = method_17165();
        for (var mesh : meshes) {
            stack.method_22903();
            try {
                (mesh.head ? model.field_3398 : model.field_3391).method_22703(stack);
                var out = buffers.getBuffer(class_1921.method_23578(mesh.texture));
                var pose = stack.method_23760();
                for (Vertex v : mesh.vertices) v.emit(out, pose, light);
            } finally {
                stack.method_22909();
            }
        }
    }
}
