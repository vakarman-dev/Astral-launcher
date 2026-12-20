import java.net.URL;
import java.io.InputStream;
import java.io.IOException;
import java.util.*;

import org.objectweb.asm.ClassReader;
import org.objectweb.asm.tree.*;
import org.objectweb.asm.tree.analysis.*;
import org.spongepowered.asm.launch.MixinBootstrap;
import org.spongepowered.asm.launch.platform.container.*;
import org.spongepowered.asm.mixin.*;
import org.spongepowered.asm.mixin.transformer.*;
import org.spongepowered.asm.service.*;

/**
 * Standalone Mixin verification. Transform two byte arrays in memory, inspect
 * injection sites and verify the resulting methods without launching the client,
 * creating game sessions or writing transformed Minecraft classes to disk.
 */
@SuppressWarnings("deprecation")
public final class MixinCheck extends MixinServiceAbstract implements IClassProvider, IClassBytecodeProvider {
    static final ClassLoader LOADER = MixinCheck.class.getClassLoader();
    public static final class State implements IGlobalPropertyService {
        private record Key(String name) implements IPropertyKey {}
        final Map<IPropertyKey, Object> values = new HashMap<>();
        public IPropertyKey resolveKey(String name) { return new Key(name); }
        public void setProperty(IPropertyKey key, Object value) { values.put(key, value); }
        public <T> T getProperty(IPropertyKey key) { return getProperty(key, null); }
        @SuppressWarnings("unchecked")
        public <T> T getProperty(IPropertyKey key, T fallback) { return (T) values.getOrDefault(key, fallback); }
        public String getPropertyString(IPropertyKey key, String fallback) {
            return Objects.toString(values.get(key), fallback);
        }
    }

    public String getName() { return "ASTRAL bytecode tests"; }
    public boolean isValid() { return true; }
    public MixinEnvironment.Phase getInitialPhase() { return MixinEnvironment.Phase.DEFAULT; }
    public IClassProvider getClassProvider() { return this; }
    public IClassBytecodeProvider getBytecodeProvider() { return this; }
    public ITransformerProvider getTransformerProvider() { return null; }
    public IClassTracker getClassTracker() { return null; }
    public IMixinAuditTrail getAuditTrail() { return null; }
    public IFeatureValidator getFeatureValidator() { return IFeatureValidator.ALLOW_ALL; }
    public IAdviceProvider getAdviceProvider() { return (level, hint) -> hint; }
    public Collection<String> getPlatformAgents() { return List.of(); }
    public IContainerHandle getPrimaryContainer() { return new ContainerHandleVirtual("astral-check"); }
    public InputStream getResourceAsStream(String name) { return LOADER.getResourceAsStream(name); }
    public URL[] getClassPath() { return new URL[0]; }
    public Class<?> findClass(String name) throws ClassNotFoundException { return findClass(name, false); }
    public Class<?> findClass(String name, boolean init) throws ClassNotFoundException {
        return Class.forName(name, init && !name.startsWith("net.minecraft."), LOADER);
    }
    public Class<?> findAgentClass(String name, boolean init) throws ClassNotFoundException {
        return findClass(name, init);
    }
    public ClassNode getClassNode(String name) throws ClassNotFoundException, IOException {
        return getClassNode(name, false);
    }
    public ClassNode getClassNode(String name, boolean run) throws ClassNotFoundException, IOException {
        return getClassNode(name, run, ClassReader.EXPAND_FRAMES);
    }
    public ClassNode getClassNode(String name, boolean run, int flags) throws ClassNotFoundException, IOException {
        try (InputStream stream = getResourceAsStream(name.replace('.', '/') + ".class")) {
            if (stream == null) throw new ClassNotFoundException(name);
            ClassNode target = new ClassNode();
            new ClassReader(stream).accept(target, flags);
            return target;
        }
    }
    void check(IMixinTransformer transformer, String id, String method, String injected) throws Exception {
        String name = "net.minecraft.class_" + id;
        ClassNode node = getClassNode(name);
        if (!transformer.transformClass(MixinEnvironment.getCurrentEnvironment(), name, node))
            throw new AssertionError("Mixin was not applied to " + name);
        boolean called = false;
        for (MethodNode m : node.methods) {
            if (!m.name.equals(method) && !m.name.contains(injected)) continue;
            new Analyzer<>(new BasicVerifier()).analyze(node.name, m);
            if (!m.name.equals(method)) continue;
            for (var insn : m.instructions) {
                if (insn instanceof MethodInsnNode call && call.owner.equals(node.name) && call.name.contains(injected))
                    called = true;
            }
        }
        if (!called) throw new AssertionError("Missing injection in " + name + "#" + method);
        System.out.println("PASS · Mixin applied and verified " + name + "#" + method);
    }
    public static void main(String[] args) throws Exception {
        MixinBootstrap.init();
        MixinEnvironment.getCurrentEnvironment().setSide(MixinEnvironment.Side.CLIENT);
        Mixins.addConfiguration("astral-cosmetics.mixins.json");
        var service = (MixinCheck) MixinService.getService();
        var transformer = service.getInternal(IMixinTransformerFactory.class).createTransformer();
        service.check(transformer, "742", "method_52814", "astral$localView");
        service.check(transformer, "1007", "<init>", "astral$create");
    }
}
