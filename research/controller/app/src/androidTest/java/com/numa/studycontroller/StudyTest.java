package com.numa.studycontroller;

import android.content.Context;
import android.os.Bundle;
import android.os.SystemClock;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.BySelector;
import androidx.test.uiautomator.Configurator;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class StudyTest {
    private UiDevice device;
    private File folder;
    private String email;
    private String password;
    private int failedTrials = 0;
    private int failedWarmups = 0;
    private static final String[] NAMES = {"flutter", "react-native", "kotlin"};
    private static final String[] PACKAGES = {"com.example.numa_superstore", "com.numareactnative", "com.numa.nativeapp"};
    private static final String PROMPT = "What is the ASUS Vivobook price?";

    private String shell(String command) throws Exception {
        return device.executeShellCommand(command);
    }
    private void save(String name, String value) throws Exception {
        try (FileOutputStream out = new FileOutputStream(new File(folder, name))) {
            out.write(value.getBytes(StandardCharsets.UTF_8));
        }
    }
    private void append(JSONObject row) throws Exception {
        try (FileOutputStream out = new FileOutputStream(new File(folder, "trials.jsonl"), true)) {
            out.write((row.toString()+"\n").getBytes(StandardCharsets.UTF_8));
        }
    }
    private void announce(String text) {
        Bundle status = new Bundle();
        status.putString("stream", text+"\n");
        InstrumentationRegistry.getInstrumentation().sendStatus(0, status);
    }
    private UiObject2 waitFor(Supplier<UiObject2> lookup) throws Exception {
        long deadline = SystemClock.elapsedRealtime()+20000;
        do {
            try {
                UiObject2 found = lookup.get();
                if (found != null) return found;
            } catch (RuntimeException ignored) {}
            SystemClock.sleep(25);
        } while (SystemClock.elapsedRealtime()<deadline);
        throw new IllegalStateException("Expected UI state not available within 20 seconds");
    }
    private UiObject2 button(String pkg, String name) throws Exception {
        return waitFor(() -> device.findObject(By.pkg(pkg).desc(name).clickable(true)));
    }
    private UiObject2 phone(String pkg, boolean flutter) throws Exception {
        return waitFor(() -> {
            if (!flutter) return device.findObject(By.pkg(pkg).desc("View Samsung Galaxy A55 5G").clickable(true));
            List<UiObject2> views = device.findObjects(By.pkg(pkg).desc("View").clickable(true));
            views.sort(Comparator.comparingInt((UiObject2 v) -> v.getVisibleCenter().y)
                .thenComparingInt(v -> v.getVisibleCenter().x));
            return views.isEmpty() ? null : views.get(0);
        });
    }
    private UiObject2 chatButton(String pkg, boolean flutter) throws Exception {
        if (!flutter) return button(pkg,"AI assistant");
        return waitFor(() -> {
            List<UiObject2> buttons = device.findObjects(By.pkg(pkg).clazz("android.widget.Button").clickable(true));
            buttons.removeIf(v -> v.getContentDescription()!=null && !v.getContentDescription().isEmpty());
            buttons.sort(Comparator.comparingInt(v -> -v.getVisibleCenter().y));
            return buttons.isEmpty() ? null : buttons.get(0);
        });
    }
    private UiObject2 sendButton(String pkg, boolean flutter) throws Exception {
        if (!flutter) return button(pkg,"Send");
        return waitFor(() -> {
            List<UiObject2> buttons = device.findObjects(By.pkg(pkg).clazz("android.widget.Button").clickable(true));
            buttons.removeIf(v -> v.getContentDescription()!=null && !v.getContentDescription().isEmpty());
            return buttons.isEmpty() ? null : buttons.get(buttons.size()-1);
        });
    }
    private void stopApps() throws Exception {
        for (String pkg : PACKAGES) shell("am force-stop "+pkg);
    }
    private void hideKeyboard() throws Exception {
        if (shell("dumpsys input_method").contains("mInputShown=true")) {
            device.pressBack();
            SystemClock.sleep(100);
        }
    }
    private void typeFlutterField(String pkg, int index, String value) throws Exception {
        if (!value.matches("[A-Za-z0-9@._+-]+")) {
            throw new IllegalArgumentException("Unsupported benchmark credential characters");
        }
        UiObject2 field=waitFor(() -> {
            List<UiObject2> fields=device.findObjects(By.pkg(pkg).clazz("android.widget.EditText"));
            fields.sort(Comparator.comparingInt(v -> v.getVisibleBounds().top));
            return fields.size()>index ? fields.get(index) : null;
        });
        android.graphics.Rect bounds=field.getVisibleBounds();
        device.click(bounds.left+bounds.width()/3, bounds.centerY());
        SystemClock.sleep(350);
        device.click(bounds.left+bounds.width()/3, bounds.centerY());
        SystemClock.sleep(350);
        shell("input text "+value);
        if (index==0) {
            waitFor(() -> device.findObject(By.pkg(pkg).clazz("android.widget.EditText").textContains(value)));
        }
        hideKeyboard();
    }
    private long ticks(String stat) {
        String[] fields = stat.substring(stat.lastIndexOf(')')+2).trim().split("\\s+");
        return Long.parseLong(fields[11])+Long.parseLong(fields[12]);
    }
    private long pss(String raw) {
        Matcher current = Pattern.compile("TOTAL PSS:\\s*(\\d+)").matcher(raw);
        if (current.find()) return Long.parseLong(current.group(1));
        Matcher legacy = Pattern.compile("(?m)^\\s*TOTAL\\s+(\\d+)").matcher(raw);
        if (legacy.find()) return Long.parseLong(legacy.group(1));
        throw new IllegalStateException("Cannot parse total process PSS");
    }
    private JSONObject metric(String pid, String framework) throws Exception {
        String log = shell("logcat -d --pid="+pid+" -v brief -s flutter:I ReactNativeJS:I NumaBench:I");
        JSONObject result = null;
        for (String line : log.split("\n")) {
            int start = line.indexOf("NUMA_BENCH ");
            if (start<0) continue;
            try {
                JSONObject value = new JSONObject(line.substring(start+11));
                if (framework.equals(value.optString("framework"))) result=value;
            } catch (Exception ignored) {}
        }
        return result;
    }
    private boolean visibleProduct(String pkg,String name) {
        UiObject2 object=device.findObject(By.pkg(pkg).textContains(name));
        if (object==null) object=device.findObject(By.pkg(pkg).descContains(name));
        return object!=null && object.getVisibleBounds().top>=100 && object.getVisibleBounds().bottom<=850 && object.getVisibleBounds().height()>0;
    }
    private boolean replyVisible(String pkg) {
        return device.hasObject(By.pkg(pkg).textContains("Catalogue assistant")) ||
            device.hasObject(By.pkg(pkg).descContains("Catalogue assistant"));
    }
    private void runTrial(int index, int repetition, int order, boolean warmup, long tickHz) throws Exception {
        String name=NAMES[index];
        String pkg=PACKAGES[index];
        String stem=(warmup ? "warmup-" : "trial-")+order+"-"+name;
        JSONObject row=new JSONObject().put("order",order).put("framework",name)
            .put("repetition",repetition).put("warmup",warmup).put("startedAtEpochMs",System.currentTimeMillis());
        try {
            row.put("stage","launch");
            stopApps();
            shell("am start -n "+pkg+"/.MainActivity");
            row.put("stage","login fields");
            waitFor(() -> {
                List<UiObject2> fields=device.findObjects(By.pkg(pkg).clazz("android.widget.EditText"));
                return fields.size()==2 ? fields.get(0) : null;
            });
            List<UiObject2> fields=device.findObjects(By.pkg(pkg).clazz("android.widget.EditText"));
            fields.sort(Comparator.comparingInt(v -> v.getVisibleBounds().top));
            boolean flutter=index==0;
            if (flutter) {
                SystemClock.sleep(1500);
                row.put("stage","Flutter email input");
                typeFlutterField(pkg, 0, email);
                row.put("stage","Flutter password input");
                typeFlutterField(pkg, 1, password);
            } else {
                fields.get(0).setText(email);
                fields.get(1).setText(password);
                SystemClock.sleep(150);
                hideKeyboard();
            }
            row.put("stage","login button");
            button(pkg,"Login").click();
            row.put("stage","catalogue after login");
            phone(pkg,flutter);
            row.put("stage","product card");
            SystemClock.sleep(300);
            UiObject2 viewPhone=phone(pkg,flutter);
            long detailStarted=SystemClock.elapsedRealtimeNanos();
            viewPhone.click();
            row.put("stage","product details");
            button(pkg,"Add to Cart");
            row.put("detailAccessibilityReadyMs",(SystemClock.elapsedRealtimeNanos()-detailStarted)/1000000.0);
            row.put("stage","back button");
            UiObject2 back=button(pkg,flutter ? "Back" : "Back to shop");
            long homeStarted=SystemClock.elapsedRealtimeNanos();
            row.put("stage","return to catalogue");
            back.click();
            phone(pkg,flutter);
            row.put("homeAccessibilityReadyMs",(SystemClock.elapsedRealtimeNanos()-homeStarted)/1000000.0);
            row.put("stage","catalogue traversal");
            save(stem+"-catalogue-idle-meminfo.txt",shell("dumpsys meminfo "+pkg));
            shell("dumpsys gfxinfo "+pkg+" reset");
            long traversalStarted=SystemClock.elapsedRealtimeNanos();
            int down=0;
            while (!visibleProduct(pkg,"Numa Oak Dining Chair") && down<16) {
                device.swipe(240,740,240,400,60);SystemClock.sleep(200);down++;
            }
            assertTrue("Final catalogue product unavailable",visibleProduct(pkg,"Numa Oak Dining Chair"));
            if (repetition==1 && !warmup) device.takeScreenshot(new File(folder,stem+"-catalogue-bottom.png"));
            int up=0;
            while (!visibleProduct(pkg,"Samsung Galaxy A55") && up<16) {
                device.swipe(240,320,240,700,60);SystemClock.sleep(200);up++;
            }
            assertTrue("First catalogue product unavailable",visibleProduct(pkg,"Samsung Galaxy A55"));
            for (int extra=0;extra<3;extra++) { device.swipe(240,320,240,700,60);SystemClock.sleep(200);up++; }
            row.put("catalogueTraversalMs",(SystemClock.elapsedRealtimeNanos()-traversalStarted)/1000000.0)
                .put("scrollDownGestures",down).put("scrollUpGestures",up);
            save(stem+"-scroll-gfxinfo.txt",shell("dumpsys gfxinfo "+pkg+" framestats"));
            String scrolledMemory=shell("dumpsys meminfo "+pkg);
            save(stem+"-post-scroll-meminfo.txt",scrolledMemory);row.put("postScrollPssKb",pss(scrolledMemory));
            if (repetition==1 && !warmup) device.takeScreenshot(new File(folder,stem+"-catalogue-top.png"));
            row.put("stage","open chat");
            chatButton(pkg,flutter).click();
            row.put("stage","chat input");
            BySelector chatField=By.pkg(pkg).clazz("android.widget.EditText");
            UiObject2 input=waitFor(() -> device.findObject(chatField));
            android.graphics.Rect inputBounds=input.getVisibleBounds();
            device.click(inputBounds.left+inputBounds.width()/3,inputBounds.centerY());
            SystemClock.sleep(800);
            shell("input text "+PROMPT.replace(" ","%s"));
            hideKeyboard();
            waitFor(() -> device.findObject(By.pkg(pkg).clazz("android.widget.EditText").textContains(PROMPT)));
            SystemClock.sleep(1000);
            String pid=shell("pidof "+pkg).trim().split("\\s+")[0];
            assertTrue("Invalid process id",pid.matches("[0-9]+"));
            row.put("pid",Integer.parseInt(pid));
            String idle=shell("dumpsys meminfo "+pkg);
            save(stem+"-idle-meminfo.txt",idle);
            row.put("idleChatPssKb",pss(idle));
            String cpuBefore=shell("cat /proc/"+pid+"/stat");
            save(stem+"-cpu-before.txt",cpuBefore);
            long taskStarted=SystemClock.elapsedRealtimeNanos();
            long sentAtEpoch=System.currentTimeMillis();
            row.put("stage","send chat message");
            sendButton(pkg,flutter).click();
            long memoryStarted=System.currentTimeMillis();
            row.put("stage","client timing event");
            JSONObject responseMetric=null;
            long deadline=SystemClock.elapsedRealtime()+60000;
            while (SystemClock.elapsedRealtime()<deadline) {
                responseMetric=metric(pid,name);
                if (responseMetric!=null) break;
                SystemClock.sleep(50);
            }
            if (responseMetric==null) throw new IllegalStateException("No client timing event");
            assertTrue("Client reported request failure",responseMetric.optBoolean("success"));
            assertEquals("Unexpected chat condition","catalogue",responseMetric.optString("mode"));
            row.put("clientMetric",responseMetric);
            row.put("stage","chat response");
            while (!replyVisible(pkg) && SystemClock.elapsedRealtime()<deadline) SystemClock.sleep(25);
            if (!replyVisible(pkg)) throw new IllegalStateException("Labelled fixture reply not visible");
            long observedAt=SystemClock.elapsedRealtimeNanos();
            row.put("chatAccessibilityReadyMs",(observedAt-taskStarted)/1000000.0)
                .put("sentAtEpochMs",sentAtEpoch);
            String cpuAfter=shell("cat /proc/"+pid+"/stat");
            long cpuEnded=SystemClock.elapsedRealtimeNanos();
            save(stem+"-cpu-after.txt",cpuAfter);
            double cpuMs=(ticks(cpuAfter)-ticks(cpuBefore))*1000.0/tickHz;
            double windowMs=(cpuEnded-taskStarted)/1000000.0;
            row.put("taskCpuMs",cpuMs).put("cpuWindowMs",windowMs)
                .put("oneCoreCpuPercent",100.0*cpuMs/windowMs);

            SystemClock.sleep(500);
            String after=shell("dumpsys meminfo "+pkg);
            save(stem+"-after-meminfo.txt",after);
            row.put("afterReplyPssKb",pss(after));
            if (repetition==1 && !warmup) device.takeScreenshot(new File(folder,stem+"-catalogue-assistant.png"));
            row.remove("stage");
            row.put("status","ok");
        } catch (Throwable error) {
            row.put("status","error").put("error",error.getClass().getSimpleName()+": "+error.getMessage());
            device.takeScreenshot(new File(folder,stem+"-failure.png"));
        } finally {
            if (row.optString("status").equals("error")) {
                if (warmup) failedWarmups++; else failedTrials++;
            }
            long remaining = 4000 - (System.currentTimeMillis() - row.optLong("startedAtEpochMs"));
            if (remaining > 0) SystemClock.sleep(remaining);
            append(row);
            stopApps();
            announce((warmup ? "WARMUP " : "TRIAL ")+order+" "+name+" "+row.optString("status"));
        }
    }

    @Test public void collect() throws Exception {
        Bundle args=InstrumentationRegistry.getArguments();
        device=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());
        Configurator.getInstance().setWaitForIdleTimeout(0);
        Configurator.getInstance().setWaitForSelectorTimeout(0);
        device.wakeUp();
        email=args.getString("email");password=args.getString("password");
        assertNotNull(email);assertNotNull(password);
        String runId=args.getString("runId","pilot");
        assertTrue(runId.matches("[a-z0-9-]{1,80}"));
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        folder=new File(context.getExternalFilesDir(null),"runs/"+runId);
        assertFalse("Run folder already exists",folder.exists());
        assertTrue(folder.mkdirs());
        int repetitions=Integer.parseInt(args.getString("repetitions","2"));
        int warmups=Integer.parseInt(args.getString("warmups","1"));
        long seed=Long.parseLong(args.getString("seed","60046"));
        long tickHz=Long.parseLong(shell("getconf CLK_TCK").trim());
        JSONObject metadata=new JSONObject().put("runId",runId).put("repetitions",repetitions)
            .put("warmupsPerFramework",warmups).put("seed",seed).put("cpuTickHz",tickHz)
            .put("prompt",PROMPT).put("mode","catalogue").put("pollIntervalMs",25)
            .put("memoryScope","Idle catalogue, post-scroll, idle chat and post-reply PSS snapshots; no pending-state or peak-memory claim")
            .put("uiTimingScope","Accessibility-state readiness including common gesture/poll overhead, not physical display presentation");
        JSONArray apps=new JSONArray();
        for (int i=0;i<NAMES.length;i++) {
            String pkg=PACKAGES[i];
            String flags=shell("dumpsys package "+pkg);
            assertFalse("Debug build installed for "+NAMES[i],flags.contains("DEBUGGABLE"));
            apps.put(new JSONObject().put("framework",NAMES[i]).put("package",pkg));
        }
        metadata.put("apps",apps);save("environment.json",metadata.toString(2));
        int order=0;
        for (int i=0;i<NAMES.length;i++) for (int j=0;j<warmups;j++) runTrial(i,j+1,++order,true,tickHz);
        assertEquals("Warmup collection failed",0,failedWarmups);
        List<int[]> trials=new ArrayList<>();
        for (int repeat=1;repeat<=repetitions;repeat++) for (int framework=0;framework<NAMES.length;framework++) trials.add(new int[]{framework,repeat});
        Collections.shuffle(trials,new Random(seed));
        order=0;
        for (int[] trial:trials) {
            runTrial(trial[0],trial[1],++order,false,tickHz);
            if (runId.startsWith("pilot") && failedTrials>0) break;
        }
        announce("RESULT_FOLDER "+folder.getAbsolutePath());
        assertEquals("Measured trials failed",0,failedTrials);
    }
}
