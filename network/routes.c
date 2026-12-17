// Single-source Dijkstra on a directed CSR graph. A monotone radix queue
// allows constant-time decrease-key and uses no dynamic allocation.
// Costs are positive integer decimeters, 0xffffffff marks disconnection.
typedef unsigned U;
#define NIL (~0u)
extern unsigned char __heap_base;
U base(void) { return (U)&__heap_base; }
static U heads[33];
static U *next, *prev, *dist;
static U bucket(U key, U low) {
    return key == low ? 0 : 32 - __builtin_clz(key ^ low);
}
static void push(U v, U b) {
    U first = heads[b];
    if (first != NIL) prev[first] = v;
    next[v] = first;
    prev[v] = NIL;
    heads[b] = v;
}
static void remove_node(U v, U b) {
    if (prev[v] == NIL) heads[b] = next[v];
    else next[prev[v]] = next[v];
    if (next[v] != NIL) prev[next[v]] = prev[v];
}
void route(U n, U m, U source, U targets) {
    U *start = (U*)base();
    U *to = start + n + 1;
    U *cost = to + m;
    U *target = cost + m;
    dist = target + n;
    next = dist + n;
    prev = next + n;
    for (U i = 0; i < n; ++i) dist[i] = NIL;
    for (U b = 0; b < 33; ++b) heads[b] = NIL;
    U low = 0;
    dist[source] = 0;
    push(source, 0);
    while (targets) {
        if (heads[0] == NIL) {
            U b = 1;
            while (b < 33 && heads[b] == NIL) ++b;
            if (b == 33) break;
            low = NIL;
            for (U v = heads[b]; v != NIL; v = next[v])
                if (dist[v] < low) low = dist[v];
            U v = heads[b];
            heads[b] = NIL;
            while (v != NIL) {
                U after = next[v];
                push(v, bucket(dist[v], low));
                v = after;
            }
        }
        U u = heads[0];
        remove_node(u, 0);
        targets -= target[u];
        for (U e = start[u]; e < start[u+1]; ++e) {
            U v = to[e], d = low + cost[e];
            if (d < low || d >= dist[v]) continue;
            if (dist[v] != NIL) remove_node(v, bucket(dist[v], low));
            dist[v] = d;
            push(v, bucket(d, low));
        }
    }
}
