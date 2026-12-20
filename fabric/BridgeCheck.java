import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

/** Link the actual intermediary classes without executing Minecraft. */
public final class BridgeCheck {
    private static Class<?> load(String type) throws Exception {
        return Class.forName(type, false, BridgeCheck.class.getClassLoader());
    }

    private static void symbol(String name, String... members) throws Exception {
        String path = "/net/minecraft/class_" + name + ".class";
        try (InputStream input = BridgeCheck.class.getResourceAsStream(path)) {
            if (input == null) throw new AssertionError(path);
            String cp = new String(input.readAllBytes(), StandardCharsets.ISO_8859_1);
            for (String member : members) {
                if (!cp.contains(member)) throw new AssertionError(path + " missing " + member);
            }
        }
    }

    public static void main(String[] args) throws Exception {
        for (String file : List.of("Layer", "Loadout", "mixin.LayersMixin", "mixin.SkinMixin")) {
            load("app.astral.cosmetics." + file).getDeclaredMethods();
        }
        symbol("742", "method_52814", "()Lnet/minecraft/class_8685;");
        symbol("1007", "(Lnet/minecraft/class_5617$class_5618;Z)V");
        symbol("922", "method_4046");
        symbol("10055", "field_53528", "field_53542");
        symbol("8685", "comp_1626", "comp_1627", "comp_1628", "comp_1629", "comp_1911");
        symbol("4588", "method_56824", "method_39415", "method_22913", "method_22922",
                "method_60803", "method_60831");
        System.out.println("PASS · verified class files and mixin targets for Fabric 1.21.4");
    }
}
