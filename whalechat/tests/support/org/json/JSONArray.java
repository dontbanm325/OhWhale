package org.json;

import java.util.*;

public class JSONArray {
    private final List<Object> list;
    public JSONArray(List<Object> list) { this.list = list; }
    public int length() { return list.size(); }
    public String optString(int index, String fallback) {
        if (index < 0 || index >= list.size()) return fallback;
        Object v = list.get(index);
        return v == null ? fallback : String.valueOf(v);
    }
    @Override public String toString() { return JSONObject.render(list); }
}
