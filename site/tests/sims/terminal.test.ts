import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate, pickGoal, reached, startDir, type GoalId } from "../../src/sims/terminal/goals";
import { lookup } from "../../src/sims/terminal/fs";
import { navigateHistory, Shell, type Flavour } from "../../src/sims/terminal/shell";

function make(flavour: Flavour, goal?: string, preset = "beacon-yard"): Shell {
  const pick = pickGoal(preset, goal);
  const yard = goal === undefined && preset === "beacon-yard";
  return new Shell({ flavour, preset: pick.preset, cwd: yard ? ["Users", "you", "Code", "beacon-yard"] : startDir(pick.id) });
}

/** Run lines and return the text printed by the last one. */
function last(sh: Shell, ...lines: string[]): string {
  let text = "";
  for (const l of lines) text = sh.run(l).out.map((e) => e.text).join("\n");
  return text;
}

const goal = (id: GoalId, sh: Shell) => reached(evaluate(id, sh));

test("pwd and prompts in both flavours", () => {
  const ps = new Shell({ flavour: "powershell", preset: "home" });
  assert.equal(ps.prompt(), "PS C:\\Users\\you>");
  assert.match(last(ps, "pwd"), /Path\n----\nC:\\Users\\you/);
  assert.match(last(ps, "Get-Location"), /C:\\Users\\you/);
  const z = new Shell({ flavour: "zsh", preset: "home" });
  assert.equal(z.prompt(), "you@mac ~ %");
  assert.equal(last(z, "pwd"), "/Users/you");
  last(z, "cd Code");
  assert.equal(z.prompt(), "you@mac Code %");
});

test("ls: PowerShell table and zsh names, hidden files", () => {
  const ps = make("powershell");
  const table = last(ps, "ls");
  assert.match(table, /Directory: C:\\Users\\you\\Code\\beacon-yard/);
  assert.match(table, /Mode\s+LastWriteTime\s+Length Name/);
  assert.match(table, /d-----.*src/);
  assert.match(table, /-a----.*README\.md/);
  assert.doesNotMatch(table, /\.gitignore/);
  assert.match(last(ps, "ls -Force"), /\.gitignore/);
  assert.match(last(ps, "dir"), /README\.md/);
  assert.match(last(ps, "Get-ChildItem"), /default\.project\.json/);
  const z = make("zsh");
  assert.doesNotMatch(last(z, "ls"), /\.gitignore/);
  assert.match(last(z, "ls"), /README\.md/);
  assert.match(last(z, "ls -a"), /\.gitignore/);
  assert.match(last(z, "ls -l"), /^total \d+\n[\s\S]*drwxr-xr-x +4 you +staff +\d+ Nov 13 14:14 src/);
});

test("ls -a in PowerShell is an error that explains itself", () => {
  const ps = make("powershell");
  const r = ps.run("ls -a");
  assert.match(r.out[0]?.text ?? "", /Missing an argument for parameter 'Attributes'/);
  assert.ok(r.notes.some((n) => /-Force/.test(n)));
});

test("cd forms: relative, .., ~, absolute, bare cd", () => {
  const z = new Shell({ flavour: "zsh", preset: "beacon-yard" });
  last(z, "cd Code/beacon-yard/src");
  assert.equal(last(z, "pwd"), "/Users/you/Code/beacon-yard/src");
  last(z, "cd ..");
  assert.equal(last(z, "pwd"), "/Users/you/Code/beacon-yard");
  last(z, "cd ~");
  assert.equal(last(z, "pwd"), "/Users/you");
  last(z, "cd /Users/you/Code");
  assert.equal(last(z, "pwd"), "/Users/you/Code");
  last(z, "cd /");
  last(z, "cd");
  assert.equal(last(z, "pwd"), "/Users/you");
  const ps = new Shell({ flavour: "powershell", preset: "beacon-yard" });
  last(ps, "cd .\\Code\\beacon-yard");
  assert.equal(ps.prompt(), "PS C:\\Users\\you\\Code\\beacon-yard>");
  last(ps, "Set-Location C:\\Users\\you");
  assert.equal(ps.prompt(), "PS C:\\Users\\you>");
  last(ps, "cd code/BEACON-YARD");
  assert.equal(ps.prompt(), "PS C:\\Users\\you\\Code\\beacon-yard>");
  last(ps, "cd ~");
  assert.equal(ps.prompt(), "PS C:\\Users\\you>");
});

test("errors look like the real shells", () => {
  const ps = make("powershell");
  const e = last(ps, "cd nowhere");
  assert.match(e, /^cd : Cannot find path 'C:\\Users\\you\\Code\\beacon-yard\\nowhere' because it does not exist\.\nAt line:1 char:1\n\+ cd nowhere\n\+ ~{10}\n/);
  assert.match(e, /CategoryInfo\s+: ObjectNotFound: \(C:\\Users\\you\\Code\\beacon-yard\\nowhere:String\) \[Set-Location\], ItemNotFoundException/);
  assert.match(e, /FullyQualifiedErrorId : PathNotFound,Microsoft\.PowerShell\.Commands\.SetLocationCommand/);
  assert.match(last(ps, "foo"), /^foo : The term 'foo' is not recognized as the name of a cmdlet, function, script file, or operable program\./);
  assert.match(last(ps, "cat nothing.txt"), /^cat : Cannot find path/);
  const z = make("zsh");
  assert.equal(last(z, "cd nowhere"), "cd: no such file or directory: nowhere");
  assert.equal(last(z, "foo"), "zsh: command not found: foo");
  assert.equal(last(z, "ls nowhere"), "ls: nowhere: No such file or directory");
  assert.equal(last(z, "cat nothing.txt"), "cat: nothing.txt: No such file or directory");
  assert.equal(last(z, "cd README.md"), "cd: not a directory: README.md");
});

test("unknown names depend on the flavour", () => {
  const z = make("zsh");
  assert.equal(last(z, "dir"), "zsh: command not found: dir");
  assert.equal(last(z, "Get-ChildItem"), "zsh: command not found: Get-ChildItem");
  const ps = make("powershell");
  assert.match(last(ps, "touch x"), /^touch : The term 'touch' is not recognized/);
});

test("mkdir: zsh needs -p, PowerShell makes parents and prints the new folder", () => {
  const z = new Shell({ flavour: "zsh", preset: "home" });
  last(z, "cd Code");
  assert.equal(last(z, "mkdir practice/one/two"), "mkdir: practice/one/two: No such file or directory");
  assert.equal(last(z, "mkdir -p practice/one/two"), "");
  assert.equal(last(z, "mkdir practice"), "mkdir: practice: File exists");
  const ps = new Shell({ flavour: "powershell", preset: "home" });
  last(ps, "cd Code");
  const t = last(ps, "mkdir practice\\one\\two");
  assert.match(t, /Directory: C:\\Users\\you\\Code\\practice\\one/);
  assert.match(t, /d-----.*two/);
  assert.match(last(ps, "mkdir practice"), /already exists/);
  const r = ps.run("mkdir server, shared, client");
  assert.equal(r.out.filter((e) => /d-----/.test(e.text)).length, 3);
});

test("touch, New-Item, cat, echo and redirection", () => {
  const z = make("zsh");
  assert.equal(last(z, "touch notes.txt", "cat notes.txt"), "");
  last(z, 'echo "hello yard" > notes.txt');
  assert.equal(last(z, "cat notes.txt"), "hello yard");
  last(z, "echo more >> notes.txt");
  assert.equal(last(z, "cat notes.txt"), "hello yard\nmore");
  assert.match(last(z, "cat README.md"), /^# Beacon Yard/);
  assert.equal(last(z, "cat src"), "cat: src: Is a directory");
  const ps = make("powershell");
  assert.match(last(ps, "New-Item notes.txt"), /-a----.*0 notes\.txt/);
  assert.match(last(ps, "New-Item notes.txt"), /already exists/);
  assert.match(last(ps, "type README.md"), /^# Beacon Yard/);
  assert.equal(last(ps, "echo hi"), "hi");
  assert.match(last(ps, "cat src"), /Access to the path .* is denied/);
});

test("copy and move variants", () => {
  const z = make("zsh");
  last(z, "cp README.md COPY.md");
  assert.match(last(z, "ls"), /COPY\.md/);
  assert.equal(last(z, "cp src x"), "cp: src is a directory (not copied).");
  last(z, "cp -r src src2");
  assert.equal(last(z, "ls src2"), "server  shared");
  last(z, "mv COPY.md src2");
  assert.match(last(z, "ls src2"), /COPY\.md/);
  last(z, "mv src2 moved");
  assert.equal(last(z, "ls moved"), "COPY.md  server   shared");
  assert.equal(last(z, "mv nothing x"), "mv: nothing: No such file or directory");
  const ps = make("powershell");
  last(ps, "Copy-Item README.md COPY.md");
  assert.match(last(ps, "ls"), /COPY\.md/);
  last(ps, "Copy-Item src src2");
  assert.doesNotMatch(last(ps, "ls src2"), /shared/);
  last(ps, "Copy-Item src src3 -Recurse");
  assert.match(last(ps, "ls src3"), /shared/);
  last(ps, "move COPY.md src3");
  assert.match(last(ps, "ls src3"), /COPY\.md/);
  last(ps, "mv src3 src4");
  assert.match(last(ps, "ls"), /src4/);
  assert.doesNotMatch(last(ps, "ls"), /src3/);
});

test("rm deletes at once and explains why that matters", () => {
  const z = make("zsh");
  const r = z.run("rm README.md");
  assert.equal(r.out.length, 0);
  assert.ok(r.notes.some((n) => /no Trash/.test(n)));
  assert.doesNotMatch(last(z, "ls"), /README/);
  assert.equal(last(z, "rm README.md"), "rm: README.md: No such file or directory");
  assert.equal(last(z, "rm src"), "rm: src: is a directory");
  assert.equal(last(z, "rm -r src", "ls"), "default.project.json");
  const ps = make("powershell");
  const p = ps.run("Remove-Item README.md");
  assert.equal(p.out.length, 0);
  assert.ok(p.notes.some((n) => /Recycle Bin/.test(n)));
  assert.match(last(ps, "rm README.md"), /^rm : Cannot find path .*README\.md' because it does not exist/);
  assert.match(last(ps, "rm src"), /Confirm/);
  assert.ok(ps.pending);
  assert.match(ps.prompt(), /\[Y\] Yes/);
  last(ps, "N");
  assert.match(last(ps, "ls"), /src/);
  last(ps, "rm src -Recurse");
  assert.doesNotMatch(last(ps, "ls"), /src/);
  assert.match(last(ps, "rm -rf x"), /A parameter cannot be found that matches parameter name 'rf'/);
});

test("clear, history, echo of variables", () => {
  const z = make("zsh");
  assert.equal(z.run("clear").clear, true);
  last(z, "pwd", "ls");
  assert.match(last(z, "history"), /^ {4}1  clear\n {4}2  pwd\n {4}3  ls\n {4}4  history$/);
  const ps = make("powershell");
  last(ps, "pwd");
  assert.match(last(ps, "history"), /Id CommandLine\n.*\n {3}1 pwd/);
  assert.equal(last(ps, "cls"), "");
});

test("exit codes: zsh $?, PowerShell $? and $LASTEXITCODE", () => {
  const z = make("zsh");
  assert.equal(last(z, "echo $?"), "0");
  last(z, "cd nowhere");
  assert.equal(last(z, "echo $?"), "1");
  assert.equal(last(z, "echo $?"), "0");
  last(z, "foo");
  assert.equal(last(z, "echo $?"), "127");
  const ps = make("powershell");
  last(ps, "cd nowhere");
  assert.equal(last(ps, "$?"), "False");
  assert.equal(last(ps, "$?"), "True");
  assert.equal(last(ps, "echo $?"), "True");
  assert.equal(last(ps, "$LASTEXITCODE"), "");
});

test("git and rojo stubs", () => {
  const ps = make("powershell");
  assert.match(last(ps, "git --version"), /^git : The term 'git' is not recognized/);
  const z = make("zsh");
  assert.match(last(z, "git --version"), /xcode-select: note: No developer tools were found/);
  const gi = new Shell({ flavour: "powershell", preset: "git-installed" });
  assert.equal(last(gi, "git --version"), "git version 2.47.0.windows.1");
  assert.equal(last(gi, "$LASTEXITCODE"), "0");
  assert.match(last(gi, "$env:Path -split ';'"), /Program Files\\Git\\cmd/);
  const gz = new Shell({ flavour: "zsh", preset: "git-installed" });
  assert.match(last(gz, "git --version"), /^git version 2\.\d+/);
  assert.equal(last(gz, "echo $PATH | tr ':' '\\n'").split("\n")[0], "/opt/homebrew/bin");
  assert.equal(last(gz, "rojo --version"), "Rojo 7.4.4");
});

test("rojo serve runs until Ctrl+C, then the exit code is 130 (zsh)", () => {
  const z = make("zsh");
  const r = z.run("rojo serve");
  assert.match(r.out.map((e) => e.text).join("\n"), /Port:\s+34872/);
  assert.equal(z.running, "rojo");
  assert.deepEqual(z.run("ls").out, []);
  const c = z.interrupt();
  assert.equal(c.out[0]?.text, "^C");
  assert.equal(z.running, null);
  assert.equal(last(z, "echo $?"), "130");
  const ps = make("powershell");
  ps.run("rojo serve");
  ps.interrupt();
  assert.equal(last(ps, "$?"), "False");
  assert.notEqual(last(ps, "$LASTEXITCODE"), "0");
});

test("tab completion: PowerShell cycles, zsh narrows then lists", () => {
  const ps = make("powershell");
  let c = ps.complete("cd sr", null);
  assert.equal(c.input, "cd .\\src\\");
  const sh = new Shell({ flavour: "powershell", preset: "home" });
  c = sh.complete("cd Do", null);
  assert.equal(c.input, "cd .\\Documents\\");
  c = sh.complete(c.input, c.state);
  assert.equal(c.input, "cd .\\Downloads\\");
  c = sh.complete(c.input, c.state);
  assert.equal(c.input, "cd .\\Documents\\");
  const z = new Shell({ flavour: "zsh", preset: "home" });
  c = z.complete("cd Do", null);
  assert.equal(c.input, "cd Do");
  assert.deepEqual(c.listing, ["Documents", "Downloads"]);
  c = z.complete("cd Dow", null);
  assert.equal(c.input, "cd Downloads/");
  const y = make("zsh");
  assert.equal(y.complete("cat REA", null).input, "cat README.md ");
  assert.equal(y.complete("cd src/sh", null).input, "cd src/shared/");
  assert.equal(y.complete("cd zzz", null).input, "cd zzz");
  assert.equal(y.complete("ls -a .gi", null).input, "ls -a .gitignore ");
  assert.equal(make("zsh").complete("mk", null).input, "mkdir ");
});

test("history navigation clamps at both ends", () => {
  const h = ["a", "b", "c"];
  assert.equal(navigateHistory(h, 3, -1), 2);
  assert.equal(navigateHistory(h, 0, -1), 0);
  assert.equal(navigateHistory(h, 2, 1), 3);
  assert.equal(navigateHistory(h, 3, 1), 3);
});

test("lesson goal: pwd then ls in home (preset home)", () => {
  for (const f of ["powershell", "zsh"] as const) {
    const g = "Run pwd, then ls, in your home folder.";
    assert.equal(pickGoal("home", g).id, "pwd-ls");
    const sh = make(f, g, "home");
    assert.equal(goal("pwd-ls", sh), false);
    sh.run("ls");
    assert.equal(goal("pwd-ls", sh), false, "ls before pwd does not count");
    sh.run("pwd");
    sh.run("ls");
    assert.equal(goal("pwd-ls", sh), true);
  }
  const ps = make("powershell", undefined, "home");
  ps.run("Get-Location");
  ps.run("Get-ChildItem");
  assert.equal(goal("pwd-ls", ps), true);
});

test("lesson goal: reach shared, ls, find Config.luau (preset beacon-yard, starts in home)", () => {
  const g = "Starting in your home folder, reach Code/beacon-yard/src/shared, then run ls and find Config.luau.";
  assert.equal(pickGoal("beacon-yard", g).id, "find-config");
  const sh = make("zsh", g);
  assert.equal(sh.prompt(), "you@mac ~ %");
  last(sh, "cd Code/beacon-yard/src/shared");
  assert.equal(goal("find-config", sh), false);
  assert.match(last(sh, "ls"), /Config\.luau/);
  assert.equal(goal("find-config", sh), true);
  const ps = make("powershell", g);
  last(ps, "cd Code");
  last(ps, "cd beacon-yard");
  last(ps, "cd src\\shared");
  last(ps, "dir");
  assert.equal(goal("find-config", ps), true);
});

test("lesson goal: practice/one/two with a single command, then cd (preset home)", () => {
  const g = "Inside Code, create practice/one/two with a single command, then cd into two.";
  assert.equal(pickGoal("home", g).id, "mkdir-nested");
  const z = make("zsh", g, "home");
  last(z, "cd Code", "mkdir practice", "mkdir practice/one", "mkdir practice/one/two", "cd practice/one/two");
  assert.equal(goal("mkdir-nested", z), false, "three commands do not count");
  const z2 = make("zsh", g, "home");
  last(z2, "cd Code", "mkdir -p practice/one/two");
  assert.equal(goal("mkdir-nested", z2), false);
  last(z2, "cd practice/one/two");
  assert.equal(goal("mkdir-nested", z2), true);
  const ps = make("powershell", g, "home");
  last(ps, "cd Code", "mkdir practice/one/two", "cd practice/one/two");
  assert.equal(goal("mkdir-nested", ps), true);
});

test("lesson goal: cd nowhere, show the exit code, cd src, show it again (preset beacon-yard)", () => {
  const g = "Run cd nowhere, then show the exit code. Then run cd src and show it again.";
  assert.equal(pickGoal("beacon-yard", g).id, "exit-codes");
  const z = make("zsh", g);
  assert.equal(z.prompt(), "you@mac beacon-yard %");
  last(z, "cd nowhere");
  assert.equal(goal("exit-codes", z), false);
  assert.equal(last(z, "echo $?"), "1");
  last(z, "cd src");
  assert.equal(last(z, "echo $?"), "0");
  assert.equal(goal("exit-codes", z), true);
  const ps = make("powershell", g);
  last(ps, "cd nowhere", "$?", "cd src", "$?");
  assert.equal(goal("exit-codes", ps), true);
  const ps2 = make("powershell", g);
  last(ps2, "cd nowhere", "$LASTEXITCODE", "cd src", "echo $LASTEXITCODE");
  assert.equal(goal("exit-codes", ps2), true);
  const order = make("zsh", g);
  last(order, "cd src", "echo $?", "cd nowhere", "echo $?");
  assert.equal(goal("exit-codes", order), false, "order matters");
});

test("challenge goal: skeleton (preset home#skeleton)", () => {
  assert.equal(pickGoal("home#skeleton").id, "skeleton");
  const z = make("zsh", undefined, "home#skeleton");
  last(z, "cd Code", "mkdir -p beacon-yard/src");
  last(z, "cd beac");
  const c = z.complete("cd beac", null);
  last(z, c.input);
  last(z, "cd src", "mkdir server shared client", "cd ..", "touch README.md");
  assert.equal(goal("skeleton", z), true);
  const ps = make("powershell", undefined, "home#skeleton");
  last(ps, "cd Code", "mkdir beacon-yard\\src");
  last(ps, ps.complete("cd beac", null).input);
  last(ps, "cd src", "mkdir server, shared, client", "cd ..", "New-Item README.md");
  assert.equal(goal("skeleton", ps), true);
  assert.ok(lookup(ps.root, ["Users", "you", "Code", "beacon-yard", "README.md"]));
});

test("preset and goal parsing falls back to a sensible default", () => {
  assert.deepEqual(pickGoal(undefined), { preset: "home", id: "pwd-ls" });
  assert.deepEqual(pickGoal("beacon-yard"), { preset: "beacon-yard", id: "find-config" });
  assert.deepEqual(pickGoal("git-installed"), { preset: "git-installed", id: "git-version" });
  assert.equal(pickGoal("nonsense").preset, "home");
});

test("the file system survives a flavour switch", () => {
  const sh = new Shell({ flavour: "zsh", preset: "home" });
  last(sh, "mkdir Code/x");
  sh.setFlavour("powershell");
  assert.match(last(sh, "ls Code"), /x/);
  assert.equal(sh.prompt(), "PS C:\\Users\\you>");
});
