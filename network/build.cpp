// Stream a highway-filtered PBF. Contract only shape points, keeping junctions,
// way ends, tile transitions and intermediate snap points on long rural roads.
#include <osmium/io/pbf_input.hpp>
#include <osmium/visitor.hpp>
#include <osmium/handler.hpp>
#include <osmium/geom/haversine.hpp>
#include <cmath>
#include <fstream>
#include <map>
#include <unordered_map>
#include <vector>
#include <string>
#include <iostream>
using namespace std;
using ID=uint64_t;
struct Node { osmium::Location coord; int visits=0; };
struct Way { vector<ID> ids; int dir; };
struct Roads:osmium::handler::Handler {
 unordered_map<ID,Node> nodes;
 vector<Way> ways;
 void node(const osmium::Node& n){ nodes[n.id()].coord=n.location(); }
 void way(const osmium::Way& w){
   auto tag=[&](const char* k){return string(w.tags().get_value_by_key(k,""));};
   if(tag("area")=="yes")return;
   for(auto k:{"motorcar","motor_vehicle","vehicle","access"}){
     auto a=tag(k);
     if(a=="private"||a=="no"||a=="agricultural"||a=="forestry")return;
     if(!a.empty())break;
   }
   auto one=tag("oneway");
   int dir=one=="-1"?2:one=="yes"||one=="true"||one=="1"||
      (one.empty()&&(tag("highway")=="motorway"||tag("junction")=="roundabout"))?1:0;
   Way way{{},dir};
   for(auto& ref:w.nodes()){
     auto it=nodes.find(ref.ref());
     if(it==nodes.end()||!it->second.coord.valid())return;
     ++it->second.visits;
     way.ids.push_back(ref.ref());
   }
   if(way.ids.size()>1){
     nodes.at(way.ids.front()).visits++;
     nodes.at(way.ids.back()).visits++;
     ways.push_back(move(way));
   }
 }
};
using Key=pair<int,int>;
Key tile(osmium::Location c){return {floor(c.lon()*2),floor(c.lat()*2)};}
struct Tile{
 unordered_map<ID,uint32_t> index;
 vector<int32_t> vertices;
 vector<uint32_t> edges;
 uint32_t add(ID id,osmium::Location c){
  auto [it,added]=index.emplace(id,index.size());
  if(added)vertices.insert(vertices.end(),{int32_t(id),int32_t(id>>32),c.x(),c.y()});
  return it->second;
 }
};
int main(int argc,char** argv){
 if(argc!=2)return 1;
 Roads r;
 osmium::io::Reader file(argv[1]);
 osmium::apply(file,r);
 file.close();
 map<Key,Tile> tiles;
 for(auto& w:r.ways){
   auto a=w.ids.front();
   auto start=r.nodes.at(a).coord,prev=start;
   double d=0;
   for(size_t i=1;i<w.ids.size();i++){
     auto b=w.ids[i];
     auto& n=r.nodes.at(b);
     d+=osmium::geom::haversine::distance(prev,n.coord);
     prev=n.coord;
     if(n.visits<2&&d<750&&tile(start)==tile(prev))continue;
     if(a!=b){
       auto& t=tiles[tile(start)];
       auto u=t.add(a,start),v=t.add(b,prev);
       t.edges.insert(t.edges.end(),{u,v,(uint32_t(max(1L,lround(d*10)))<<2)|uint32_t(w.dir)});
     }
     a=b; start=prev; d=0;
   }
 }
 if(tiles.empty())return 2;
 for(auto& [key,t]:tiles){
   ofstream f(to_string(key.first)+"_"+to_string(key.second)+".net",ios::binary);
   f.exceptions(ios::badbit|ios::failbit);
   uint32_t header[]={0x314c4c46,uint32_t(t.index.size()),uint32_t(t.edges.size()/3)};
   f.write((char*)header,sizeof(header));
   f.write((char*)t.vertices.data(),4*t.vertices.size());
   f.write((char*)t.edges.data(),4*t.edges.size());
 }
 cerr<<tiles.size()<<" tiles for "<<r.ways.size()<<" ways"<<endl;
}
