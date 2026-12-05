// Serves ../index.html on http://127.0.0.1:8790 (only for previewing; the page also opens by double-click).
const http = require("http");
const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "..", "index.html");
http
  .createServer((req, res) => {
    if (req.url.split("?")[0] !== "/") {
      res.writeHead(404).end();
      return;
    }
    const body = fs.readFileSync(file);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": body.length, "Cache-Control": "no-store" });
    res.end(body);
  })
  .listen(8790, "127.0.0.1", () => console.log("demo on http://127.0.0.1:8790"));
