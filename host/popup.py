"""Display an expiring invitation in the current desktop only."""

import json
import sys
import time
import tkinter as tk
from tkinter import messagebox

data = json.load(sys.stdin)
window = tk.Tk()
window.title("Codex Web Remote")
window.configure(bg="white", padx=22, pady=14)
window.resizable(False, False)
if data.get("error"):
    window.withdraw()
    messagebox.showerror("Codex Web Remote", data["error"])
    window.destroy()
    sys.exit(0)
font = "DejaVu Sans"
teal = "#154e40"
rows = data["rows"]
scale = max(3, min(7, (window.winfo_screenheight()-300)//len(rows)))
size = len(rows)*scale
tk.Label(window, bg="white", fg=teal,
         text="Codex Web Remote   ·   "+("View only" if data["view"] else "Pair device"),
         font=(font, 14, "bold")).pack()
tk.Label(window, bg="white", fg="#274c43", text="Scan the QR in your browser or paste the code below.",
         font=(font, 10)).pack(pady=(6, 0))
canvas = tk.Canvas(window, width=size, height=size, bg="white", highlightthickness=0)
canvas.pack()
for y, row in enumerate(rows):
    for x, cell in enumerate(row):
        if cell == "1":
            canvas.create_rectangle(x*scale, y*scale, (x+1)*scale, (y+1)*scale, fill="black", outline="")
def field(value, label):
    frame = tk.Frame(window, bg="white")
    frame.pack(pady=3, fill="x")
    def copy():
        window.clipboard_clear()
        window.clipboard_append(value)
        button.configure(text="Copied")
        window.after(3000, lambda: button.configure(text=label))
    entry = tk.Entry(frame, font=("DejaVu Sans Mono", 10), justify="center", width=max(42, len(value)+1))
    entry.insert(0, value)
    entry.configure(state="readonly", readonlybackground="#eef6f1")
    entry.pack(side="left", fill="x", expand=True, padx=(0, 8), ipady=6)
    button = tk.Button(frame, text=label, font=(font, 10), command=copy, bg=teal, fg="white", width=9, relief="flat")
    button.pack(side="right")
field(data["url"], "Copy URL")
field(data["code"], "Copy code")
clock = tk.Label(window, bg="white", fg="#48635d", font=(font, 10))
clock.pack(pady=(8, 4))
tk.Button(window, text="Close", font=(font, 10), command=window.destroy, relief="flat", width=10).pack()
def tick():
    left = int(data["until"]/1000-time.time())
    if left < 1:
        window.destroy()
        return
    clock.configure(text=f"One use  ·  {left//60:02d}:{left%60:02d} left  ·  Keep this code private")
    window.after(1000, tick)
window.bind("<Escape>", lambda _: window.destroy())
tick()
window.mainloop()
