# Unity checks

These worked on Mason's desktop on 2026-12-24 with Unity 6000.7.1f1, HDRP, Pipeline 1.0.0 and Unity CLI 1.4.0. If one fails, look it up with `unity command --query <term>` and correct this file. Use full paths.

## Before making the copy

- Match `ProjectSettings/ProjectVersion.txt` against `unity editors`. Installing a version needs Mason's yes, and his click on the Windows prompt.
- Add Windows IL2CPP build support, and Windows Dedicated Server if the game has a server.
- Check `unity auth status` and `unity status`, which lists every open Editor on the PC.

## Set up the copy

- `com.unity.pipeline` 1.0.0 or later must be in `Packages/manifest.json`. Without it, agents can't drive a windowless Editor.
- Run `unity vcs merge-setup` and `git lfs install --local`. Commit the `.gitattributes` changes. For LFS, cover images, models, audio, video and fonts, plus `.exr`, `.hdr`, `.blend`, `.abc`, `.bvh`, `.mesh`, `.bytes` and `.raw`. Large baked `.asset` files need their own paths, since most `.asset` files are small text.
- Turn on Run In Background in the project settings. An unfocused game can freeze without it.
- Name every package the game's code will use in the manifest, such as Burst, Collections and Mathematics, rather than relying on another package to bring them.
- Set the scripting backend the docs name for the release build.
- For HDRP upscaling (DLSS and FSR), add the `com.unity.modules.nvidia` and `com.unity.modules.amd` modules.
- Open the project once without a window, let it import, and read the log for errors. Commit what Unity changed.

## Prove it in a throwaway worktree

```bash
git worktree add ../wt/check -b chore/check
robocopy Library ../wt/check/Library //E //MT:16 //NFL //NDL    # only while no Editor is open on the main copy; exit codes under 8 are fine
unity test <worktree> --mode EditMode --non-interactive --format json --output <scratch>/tests.xml
```

`unity test` exits with 0 for a pass, 8 for failed tests, and 6 for no verdict, usually compile errors.

```bash
"C:/Program Files/Unity/Hub/Editor/<version>/Editor/Unity.exe" -batchmode -projectPath <worktree> -logFile <scratch>/editor.log &
unity status --until-ready --timeout 600 --project-path <worktree> --format json
unity command script eval --project-path <worktree> -- --file <C# statements that open the scene, with a return>
unity command editor set_auto_tick --project-path <worktree> -- --enabled true
unity command editor.playmode set_run_in_background --project-path <worktree> -- --enabled true
unity command editor.playmode start --project-path <worktree>
unity command capture game_view --project-path <worktree> -- --source camera --output-path <scratch>/shot.png
unity command console get --project-path <worktree> -- --level error --tail 20
unity command script eval --project-path <worktree> --timeout 1800 -- --file <a script that calls BuildPipeline.BuildPlayer>
unity close <worktree>
```

- HDRP's first capture in a new worktree is pure white. Take two and look at the second.
- A screenshot can come from a frozen game. Check that the frame count rises first.
- `--source screen` includes the UI, but came out distorted on Nanite. *verify* it on each game.
- Restart the Editor after a compile that failed partway. Burst can keep running the old code.
- Leave play mode before building. The first build compiles shaders and takes minutes.
- A build rewrites settings files. Put back what you didn't mean to change.
- Start the build with `-batchmode -nographics` and read its log. It keeps running, so stop the one you started.
- Frame rates only count from a built game in a window, with nothing else running.
