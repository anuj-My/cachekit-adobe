/*
 * CacheKit — After Effects host script (ExtendScript / ES3).
 * Called from the panel via CSInterface evalScript. Every function returns a string:
 * a result on success, or "ERR:<message>" on failure.
 */

function ck_wrap(fn) {
  try {
    var r = fn();
    return r === undefined ? "ok" : String(r);
  } catch (e) {
    return "ERR:" + (e && e.message ? e.message : String(e));
  }
}

function ck_activeComp() {
  var item = app.project ? app.project.activeItem : null;
  if (!item || !(item instanceof CompItem)) {
    throw new Error("Open or select a composition first.");
  }
  return item;
}

function ck_ping() {
  return ck_wrap(function () { return "AE " + app.version; });
}

/** Purges RAM caches (image cache, snapshots, undo). */
function ck_purge() {
  return ck_wrap(function () {
    app.purge(PurgeTarget.ALL_CACHES);
    return "ok";
  });
}

/** Places a new layer at the playhead for `dur` seconds (0 = whole comp). */
function ck_timeLayer(comp, layer, dur) {
  var compEnd = comp.displayStartTime + comp.duration;
  if (dur > 0 && comp.time < compEnd - comp.frameDuration) {
    var start = comp.time;
    layer.startTime = start;
    layer.inPoint = start;
    layer.outPoint = Math.min(start + dur, compEnd);
  }
}

function ck_addAdjustment(dur) {
  return ck_wrap(function () {
    var comp = ck_activeComp();
    app.beginUndoGroup("CacheKit: Add adjustment layer");
    try {
      var layer = comp.layers.addSolid([1, 1, 1], "Adjustment Layer", comp.width, comp.height, comp.pixelAspect, comp.duration);
      layer.adjustmentLayer = true;
      layer.label = 5; // lavender, like AE's built-in adjustment layers
      ck_timeLayer(comp, layer, dur);
    } finally {
      app.endUndoGroup();
    }
    return "ok";
  });
}

function ck_addText(text, dur) {
  return ck_wrap(function () {
    var comp = ck_activeComp();
    app.beginUndoGroup("CacheKit: Add text layer");
    try {
      var layer = comp.layers.addText(text || "Your text");
      var prop = layer.property("Source Text");
      var doc = prop.value;
      doc.fontSize = Math.round(comp.height / 12);
      doc.fillColor = [1, 1, 1];
      doc.justification = ParagraphJustification.CENTER_JUSTIFY;
      prop.setValue(doc);
      layer.property("Transform").property("Position").setValue([comp.width / 2, comp.height / 2]);
      ck_timeLayer(comp, layer, dur);
    } finally {
      app.endUndoGroup();
    }
    return "ok";
  });
}

function ck_matches(layer, kind) {
  if (kind === "text") return layer instanceof TextLayer;
  if (kind === "adjustment") return layer.adjustmentLayer === true;
  return false;
}

function ck_count(kind) {
  return ck_wrap(function () {
    var item = app.project ? app.project.activeItem : null;
    if (!item || !(item instanceof CompItem)) return "0";
    var n = 0;
    for (var i = 1; i <= item.numLayers; i++) {
      if (ck_matches(item.layer(i), kind)) n++;
    }
    return String(n);
  });
}

/** Removes matching layers from the active comp. Returns "removed,skipped". */
function ck_remove(kind) {
  return ck_wrap(function () {
    var comp = ck_activeComp();
    var removed = 0;
    var skipped = 0;
    app.beginUndoGroup("CacheKit: Remove " + kind + " layers");
    try {
      for (var i = comp.numLayers; i >= 1; i--) {
        var layer = comp.layer(i);
        if (!ck_matches(layer, kind)) continue;
        if (layer.locked) { skipped++; continue; }
        layer.remove();
        removed++;
      }
    } finally {
      app.endUndoGroup();
    }
    return removed + "," + skipped;
  });
}
