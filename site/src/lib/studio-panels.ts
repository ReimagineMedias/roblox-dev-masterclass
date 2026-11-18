/**
 * The Roblox Studio window, as the course teaches it: six panels, what each is
 * for, what working developers do with it, and the lessons that teach it.
 * Every claim is drawn from those lessons (studio-tour, playtesting,
 * building-in-studio and the setup and editor lessons); lesson refs are
 * checked against the course when the page builds, so a renamed lesson fails
 * the build instead of leaving a dead link.
 */

export const PANEL_IDS = ["explorer", "properties", "viewport", "output", "toolbox", "script-editor"] as const;
export type PanelId = (typeof PANEL_IDS)[number];

export interface StudioPanel {
  id: PanelId;
  name: string;
  /** One line under the name. */
  tagline: string;
  /** What it is. */
  what: string;
  /** What experienced developers use it for. */
  pros: string[];
  /** Lesson refs ("module/slug") that teach it, most useful first, each with why. */
  lessons: { ref: string; why: string }[];
}

export const STUDIO_PANELS: StudioPanel[] = [
  {
    id: "explorer",
    name: "Explorer",
    tagline: "The tree of everything in the place",
    what: "Explorer lists every object in the place as a tree. The top level is services: Workspace, Lighting, ReplicatedStorage, ServerScriptService, StarterPlayer and more. Workspace holds the 3D world, so code does not live there.",
    pros: [
      "Jump to its search box with Ctrl+Shift+X (Cmd+Shift+X on a Mac) and type before scrolling. Search understands properties too, such as Anchored = false.",
      "Read the tree as a map of where code runs: a Script in a server container runs on the server, a LocalScript in a container copied to the player runs on a client.",
      "Keep two layouts: one for building with Explorer, Properties and the Toolbox open, and one for scripting with Output, the command bar and a narrow Explorer.",
    ],
    lessons: [
      { ref: "m1-studio/studio-tour", why: "Explorer and Properties, with the search shortcut" },
      { ref: "m1-studio/data-model", why: "Every service, and where things live" },
      { ref: "m1-studio/parts-and-world", why: "Selecting and grouping parts and models" },
    ],
  },
  {
    id: "properties",
    name: "Properties",
    tagline: "Everything about the selected object",
    what: "Properties shows the object selected in Explorer or the viewport. Select nothing and it is empty: that is an empty selection, not a broken install. At the bottom sit two sections you will use constantly, Tags and Attributes.",
    pros: [
      "Flip Anchored and CanCollide and pick a material while building.",
      "Use Tags, strings that CollectionService code looks for, to mark things without hard-wiring their names.",
      "Invent Attributes, named values on an object, to pass small settings from the place to code.",
    ],
    lessons: [
      { ref: "m1-studio/studio-tour", why: "Tags and Attributes on a coin pad during Play" },
      { ref: "m1-studio/parts-and-world", why: "Anchored, CanCollide, materials and pivots" },
      { ref: "m1-studio/data-model", why: "How properties relate to the objects in the tree" },
    ],
  },
  {
    id: "viewport",
    name: "Viewport",
    tagline: "The big 3D view in the middle",
    what: "The viewport is where the place is drawn. In edit mode the Beacon Yard game shows only sky, because its server code builds the arena when you press Play. The editor camera is a tool, not part of the game.",
    pros: [
      "Learn the camera and the transform keys early: F flies the camera to the selection, and 2, 3 and 4 pick the Move, Scale and Rotate tools.",
      "Switch between edit mode and the Play, Run and Team Test modes, and read the blue client and green server views.",
      "Move and snap parts here: after a move, a number box lets you type an exact distance.",
    ],
    lessons: [
      { ref: "m1-studio/studio-tour", why: "The camera, shortcuts and what edit mode shows" },
      { ref: "m1-studio/playtesting", why: "Play, Run, Team Test, and the client and server views" },
      { ref: "m1-studio/building-in-studio", why: "Move, scale, rotate and snap" },
    ],
  },
  {
    id: "output",
    name: "Output",
    tagline: "The log of what your code did",
    what: "Output is the log. Every print, every warn and every error lands there. Next to it, the command bar runs one piece of Luau right now, outside any script (Ctrl+9 jumps to it).",
    pros: [
      "Turn on Show Context on day one, so each line says whether it came from the Client or the Server.",
      "Filter down to errors, or to one side, instead of scrolling a noisy log.",
      "Press Ctrl+K to clear the log; it does not stop the test. Use the command bar to inspect or change the running copy, knowing Stop throws the change away.",
    ],
    lessons: [
      { ref: "m1-studio/studio-tour", why: "Output and the command bar" },
      { ref: "m1-studio/playtesting", why: "Reading Output during a test" },
      { ref: "m10-testing-performance/debugging", why: "Breakpoints, F9 and what a line is telling you" },
    ],
  },
  {
    id: "toolbox",
    name: "Toolbox",
    tagline: "A window into the Creator Store",
    what: "The Toolbox is Studio's window into the Creator Store: models, meshes, images, audio, plugins and fonts made by Roblox and by other creators. It is the fastest way to fill a world, and the most common way games get compromised.",
    pros: [
      "Read the asset page before inserting: the creator, the ratings, the licence, and whether the model contains scripts.",
      "Read every script in an inserted model and look for require with a number, the mark of a hidden backdoor. Delete what a tree does not need.",
      "Build once and share models as Packages instead of copying them from the Toolbox into every place.",
    ],
    lessons: [
      { ref: "m1-studio/building-in-studio", why: "Toolbox, licences, backdoors and Packages" },
      { ref: "m3-client-server/security", why: "Why a hidden require is dangerous" },
      { ref: "m1-studio/studio-plugins", why: "Plugins pros use, found through the same store" },
    ],
  },
  {
    id: "script-editor",
    name: "Script editor",
    tagline: "Where Luau is written, inside Studio",
    what: "Studio's built-in editor, with autocomplete, type checking and live collaborative editing. It opens in a tab next to the viewport (the picture stacks them so you can see both). The Beacon Yard game's code, though, lives as files on disk, and a tool called Rojo copies it into Studio.",
    pros: [
      "Use it for quick fixes, for Team Create places without file sync and for your first lines of code.",
      "Move real projects to files and an external editor: code kept in the place file cannot be diffed by Git or checked by linters.",
      "Remember that a line typed here and never saved on disk is overwritten at the next Rojo sync.",
    ],
    lessons: [
      { ref: "m0-orientation/setup-1", why: "Studio's editor compared with VS Code" },
      { ref: "m-1-before-you-start/pre-editor", why: "Which editor to use, and why" },
      { ref: "m9-pro-workflow/rojo-and-git", why: "What happens to an edit made only in Studio" },
      { ref: "m2-luau/luau-types", why: "Strict types, shown in Studio's editor" },
    ],
  },
];

export function getPanel(id: string): StudioPanel | undefined {
  return STUDIO_PANELS.find((p) => p.id === id);
}
