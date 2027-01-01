// What Unity says to the page. The page sets window.reaversYard.emit before the player starts.
mergeInto(LibraryManager.library, {
  ReaversYardEmit: function (type, json) {
    var yard = typeof window !== "undefined" ? window.reaversYard : null;
    if (yard && typeof yard.emit === "function") yard.emit(UTF8ToString(type), UTF8ToString(json));
  }
});
