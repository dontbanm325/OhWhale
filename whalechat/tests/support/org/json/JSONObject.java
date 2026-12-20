package org.json;

import java.util.*;

/** Minimal runnable org.json replacement for JVM tests (android.jar's is a stub). */
public class JSONObject {
    private final Map<String, Object> map = new LinkedHashMap<String, Object>();
    public JSONObject() {}
    public JSONObject(String text) { parseObject(text); }

    private void parseObject(String text) {
        int[] pos = {0};
        Object o = parseValue(text, pos);
        if (!(o instanceof Map)) throw new RuntimeException("not object");
        @SuppressWarnings("unchecked") Map<String,Object> m = (Map<String,Object>) o;
        map.clear(); map.putAll(m);
    }
    static Object parseValue(String s, int[] p) {
        skip(s, p);
        if (p[0] >= s.length()) throw new RuntimeException("eof");
        char c = s.charAt(p[0]);
        if (c == '{') {
            p[0]++;
            Map<String,Object> m = new LinkedHashMap<String,Object>();
            skip(s, p);
            if (p[0] < s.length() && s.charAt(p[0]) == '}') { p[0]++; return m; }
            while (true) {
                skip(s, p);
                String k = (String) parseString(s, p);
                skip(s, p);
                if (s.charAt(p[0]++) != ':') throw new RuntimeException("colon");
                Object v = parseValue(s, p);
                m.put(k, v);
                skip(s, p);
                char sep = s.charAt(p[0]++);
                if (sep == '}') return m;
                if (sep != ',') throw new RuntimeException("comma");
            }
        }
        if (c == '[') {
            p[0]++;
            List<Object> list = new ArrayList<Object>();
            skip(s, p);
            if (p[0] < s.length() && s.charAt(p[0]) == ']') { p[0]++; return list; }
            while (true) {
                list.add(parseValue(s, p));
                skip(s, p);
                char sep = s.charAt(p[0]++);
                if (sep == ']') return list;
                if (sep != ',') throw new RuntimeException("comma");
            }
        }
        if (c == '"') return parseString(s, p);
        if (s.startsWith("true", p[0])) { p[0] += 4; return Boolean.TRUE; }
        if (s.startsWith("false", p[0])) { p[0] += 5; return Boolean.FALSE; }
        if (s.startsWith("null", p[0])) { p[0] += 4; return null; }
        int start = p[0];
        while (p[0] < s.length() && "-+.eE0123456789".indexOf(s.charAt(p[0])) >= 0) p[0]++;
        if (start == p[0]) throw new RuntimeException("value");
        String num = s.substring(start, p[0]);
        if (num.indexOf('.') >= 0 || num.indexOf('e') >= 0 || num.indexOf('E') >= 0) return Double.parseDouble(num);
        return Long.parseLong(num);
    }
    static String parseString(String s, int[] p) {
        if (s.charAt(p[0]++) != '"') throw new RuntimeException("string");
        StringBuilder sb = new StringBuilder();
        while (p[0] < s.length()) {
            char c = s.charAt(p[0]++);
            if (c == '"') return sb.toString();
            if (c == '\\') {
                char e = s.charAt(p[0]++);
                switch (e) {
                    case 'n': sb.append('\n'); break;
                    case 'r': sb.append('\r'); break;
                    case 't': sb.append('\t'); break;
                    case 'b': sb.append('\b'); break;
                    case 'f': sb.append('\f'); break;
                    case 'u': sb.append((char) Integer.parseInt(s.substring(p[0], p[0] + 4), 16)); p[0] += 4; break;
                    default: sb.append(e);
                }
            } else sb.append(c);
        }
        throw new RuntimeException("unterminated string");
    }
    static void skip(String s, int[] p) { while (p[0] < s.length() && Character.isWhitespace(s.charAt(p[0]))) p[0]++; }

    public JSONObject optJSONObject(String key) { Object v = map.get(key); return v instanceof Map ? wrap((Map<String,Object>) v) : null; }
    public JSONArray optJSONArray(String key) { Object v = map.get(key); return v instanceof List ? new JSONArray((List<Object>) v) : null; }
    public String optString(String key) { return optString(key, ""); }
    public String optString(String key, String fallback) { Object v = map.get(key); return v == null ? fallback : String.valueOf(v); }
    public int optInt(String key, int fallback) { Object v = map.get(key); return v instanceof Number ? ((Number) v).intValue() : fallback; }
    public boolean optBoolean(String key, boolean fallback) { Object v = map.get(key); return v instanceof Boolean ? ((Boolean) v) : fallback; }
    public boolean has(String key) { return map.containsKey(key); }
    public JSONObject put(String key, Object value) { map.put(key, value); return this; }
    public JSONObject put(String key, int value) { map.put(key, value); return this; }
    public JSONObject put(String key, boolean value) { map.put(key, value); return this; }
    public String toString(int indent) { return toString(); }
    @Override public String toString() { return render(map); }
    static JSONObject wrap(Map<String,Object> m) { JSONObject o = new JSONObject(); o.map.putAll(m); return o; }
    static String render(Object v) {
        if (v == null) return "null";
        if (v instanceof String) return "\"" + ((String) v).replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
        if (v instanceof Map) {
            StringBuilder sb = new StringBuilder("{");
            boolean first = true;
            for (Map.Entry<?,?> e : ((Map<?,?>) v).entrySet()) {
                if (!first) sb.append(',');
                first = false;
                sb.append(render(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));
            }
            return sb.append('}').toString();
        }
        if (v instanceof List) {
            StringBuilder sb = new StringBuilder("[");
            boolean first = true;
            for (Object o : (List<?>) v) { if (!first) sb.append(','); first = false; sb.append(render(o)); }
            return sb.append(']').toString();
        }
        return String.valueOf(v);
    }
}
