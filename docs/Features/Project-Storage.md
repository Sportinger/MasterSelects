# Where projects live

Where your project is kept decides how safe it is. The toolbar always tells you. For the basics, start at [Projects and saving](./Project-Persistence.md).

<!-- picture pending: kind=editor-shot; shows=the window Where this project is saved, opened from the save status chip; callouts=1 Save status, 2 Folder on this device, 3 This browser, 4 Cloud; state=a folder project open and saved in Chrome, the chip clicked once; caption=1 — Save status: click it while it reads Saved. 2 — Folder on this device: the project folder and whether it is saved. 3 — This browser: Not here for a folder project. 4 — Cloud: holds a copy only for a shared project. -->

## Options

### The places

**Folder on this computer** is the safest place. Chrome and Edge on a computer use it for every new project. The project is as safe as your disk, and you can copy the folder like any other.

**Browser storage** is used where a browser has no folder dialog: Firefox, Safari, iPhone, iPad and Android browsers. The project lives inside the browser. Clearing the site data, or the browser cleaning up a full disk, can delete it. The status then reads **Saved - Browser local**, or **Saved - Browser local, may be cleared** when the browser did not promise to keep it.

**Temporary storage** is a last resort for private windows, in-app browsers and old browsers that refuse permanent storage. The project can be gone when the window closes. A red note says **Projects are only kept temporarily in this browser**, and the status reads **Saved - Temporary storage**.

**Native Helper folder** gives Firefox and Safari a real folder too. It needs the [Native Helper](./Native-Helper.md) running on your computer.

### Where this project is saved

Click the **Save status** chip while it reads **Saved**. *Where this project is saved* lists three places, those that hold the project first: **Folder on this device** (**Folder on this computer** through the Native Helper), **This browser** and **Cloud**. A place that does not hold the project reads **Not here**; Cloud holds a copy only for a [shared project](./guides/working-together.md). **Close** or Escape closes it.

### Save permanently

A project in temporary storage shows a **Temporary · Save permanently** button beside the status (only **Save** on a phone). It opens *This project is only temporary* with the best way out for your device as one big button:

**Save to a folder** asks for a folder and opens the project from there, with its whole history. The temporary copy is removed only after the folder copy opens and holds your last change.

**Keep in this browser** moves the project into the browser's permanent storage, where it survives closing the window.

**Download project file** saves a `.msproj` file with the whole project. Open it later with **Import .msproj** in the Choose project dialog, or **Open Project... > Import .msproj archive…**. The open project stays temporary.

**More options** holds the other ways out, one line each, such as **Download a backup**. **Ask to keep it** asks the browser to promise not to clear MasterSelects' storage. Some browsers say yes without asking you, some ask, some say no.

Projects left in temporary storage from an earlier session show **Temporary · Move N temporary projects**. It opens *Some projects are still temporary* and moves them into permanent browser storage. Close other tabs of the project first: Save permanently waits until only one tab has it open.

### iPhone and iPad

Safari deletes a website's storage after seven days without a visit. A web app on the Home Screen is spared. So in a Safari tab, a project in browser storage shows **Not safe yet · Keep safe**. It opens *This project can get lost* with five steps:

1. **Download this project** – the new app starts empty.
2. **Tap Share** in Safari's toolbar or menu.
3. **Tap Add to Home Screen**, maybe under More. Keep "Open as Web App" on.
4. **Open the new icon.**
5. **Open Project → Import**: in the app, choose **Import .msproj** and pick the downloaded file.

The button stays until the project is safe.

### Install as an app

In Chrome and Edge on a computer, you can install MasterSelects as an app. The app keeps folder access after a browser restart, so projects do not ask for their folder again. When the browser offers it, the **Choose project** dialog (while it shows **Resume**) and the **Reconnect media** dialog show **Install MasterSelects to keep folder access** with an **Install** button. Folders you allowed in a browser tab must be allowed once more in the app.

### Media in browser storage

Safari cannot remember where a file sits on your disk. So there, imported media are copied into the project by default, and a note shows how much space the copies take. **Link future imports** in that note, or **Edit → Settings... → Import → Copy media that cannot stay linked**, changes this for the device. In Chrome and Edge media stay where they are, unless you switch on **Copy media to project folder**.

## Limits

- A browser-storage project belongs to one browser on one device. To move it, download it as a `.msproj` file.
- Clearing site data deletes browser-storage projects. Clearing the recent list does not.
- Below about 1 GB of free browser storage, the status warns: **Saved - storage almost full**. A click opens **Save As**.
- A Home Screen app on iPhone and iPad has its own storage. Projects from Safari do not appear there until you import them.

## Technical details

Storage backends, the temporary fallback and folder permissions: [Projects: inside](./Project-Internals.md#storage-backends).
