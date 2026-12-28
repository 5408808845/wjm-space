#pragma once
#include <algorithm>
#include <cmath>
#include <array>
#include <vector>
#include <string>
#include <fstream>
#include <limits>
#include <cstdint>
#include <stdexcept>

namespace wjm {
using std::sin;
using std::cos;
using std::sqrt;
using std::clamp;
constexpr double pi=3.14159265358979323846, tau=pi*2, deg=pi/180;
inline double sat(double x){return clamp(x,0.,1.);}
inline double smooth(double x){x=sat(x);return x*x*(3-2*x);}
inline double approach(double a,double b,double delta){return a+clamp(b-a,-delta,delta);}
inline double mix(double a,double b,double f){return a+f*(b-a);}
struct V {
    double x=0,y=0,z=0;
    V operator+(V b)const{return {x+b.x,y+b.y,z+b.z};}
    V operator-(V b)const{return {x-b.x,y-b.y,z-b.z};}
    V operator-()const{return {-x,-y,-z};}
    V operator*(double s)const{return {x*s,y*s,z*s};}
    V operator/(double s)const{return *this*(1/s);}
    V& operator+=(V b){return *this=*this+b;}
    V& operator-=(V b){return *this=*this-b;}
    double dot(V a)const{return x*a.x+y*a.y+z*a.z;}
    V cross(V a)const{return {y*a.z-z*a.y,z*a.x-x*a.z,x*a.y-y*a.x};}
    double len2()const{return dot(*this);}
    double len()const{return sqrt(len2());}
    V norm()const{return *this/std::max(1.e-15,len());}
    V rotate(V axis,double rad)const{return *this*cos(rad)+axis.cross(*this)*sin(rad)+axis*(axis.dot(*this)*(1-cos(rad)));}
};
struct Basis {
    V r{1,0,0},u{0,1,0},f{0,0,1};
    V transform(V v)const{return r*v.x+u*v.y+f*v.z;}
    V inverse(V v)const{return {v.dot(r),v.dot(u),v.dot(f)};}
    static Basis look(V d,V up={0,1,0}){
        d=d.norm();
        if(std::abs(up.dot(d))>.9999)up=std::abs(d.z)<.99?V{0,0,1}:V{1,0,0};
        V right=up.cross(d).norm();
        return {right,d.cross(right),d};
    }
    void turn(double yaw,double pitch,double roll){
        V forward=f.rotate(u,yaw), right=r.rotate(u,yaw);
        forward=forward.rotate(right,-pitch);
        *this=look(forward,u.rotate(right,-pitch).rotate(forward,roll));
    }
};
struct Star {
    std::string name,kind;
    uint32_t color=0;
    double radius=1;
    V pos;
    double temp=5000;
};
struct Body {
    std::string name,type,id;
    double radius=0,axis=0,period=1,ecc=0,phase=0,inclination=0,node=0,clouds=0;
    int parent=-1;
    uint32_t seed=0;
    bool ring=false;
    V pos;
    // Orbit conventions, time units and coordinate frame from Deep Space / astronomy.js.
    V orbit(double tSeconds)const{
        const double mean=tau*(phase+tSeconds/(3600*period));
        double e=mean;
        for(int i=0;i<6;i++)e-=(e-ecc*sin(e)-mean)/(1-ecc*cos(e));
        return V{axis*(cos(e)-ecc),0,axis*sqrt(1-ecc*ecc)*sin(e)}.rotate({1,0,0},inclination).rotate({0,1,0},node);
    }
    // Keep hull and follow camera above the highest terrain. Giant atmospheres
    // require extra clearance. Nobody can dock a 10 km hull in a small bay.
    double clearance()const{return std::max(50000.,radius*(type.find("Giant")!=std::string::npos?.10:.022));}
};
struct System {
    std::string id,name,call,latin,region;
    V cell;
    std::vector<Star> suns;
    std::vector<Body> planets;
    void update(double seconds){
        for(auto& b:planets)b.pos=b.orbit(seconds)+(b.parent>=0?planets[b.parent].pos:V{});
    }
};
inline std::vector<System> loadGalaxy(const std::string& path="data/galaxy.tsv"){
    std::ifstream file(path);
    if(!file)throw std::runtime_error("Missing "+path);
    std::vector<System> out;
    out.reserve(1024);
    std::string line;
    std::array<std::string,18> v;
    size_t count=0;
    while(std::getline(file,line)){
        size_t index=0,start=0,end;
        do{
            end=line.find('\t',start);
            v.at(index++)=line.substr(start,end-start);
            start=end+1;
        }while(end!=std::string::npos);
        auto d=[&](int i){return std::stod(v[i]);};
        if(v[0]=="S"&&index==11){
            System& s=out.emplace_back();
            s.id=v[1];s.name=v[2];s.call=v[3];s.cell={d(4),d(5),d(6)};
            s.latin=v[9];s.region=v[10];
        }else if(v[0]=="L"&&index==9&&!out.empty()){
            Star& s=out.back().suns.emplace_back();
            s.name=v[1];s.kind=v[2];s.color=std::stoul(v[3]);s.radius=d(4);s.pos={d(5),d(6),d(7)};s.temp=d(8);
        }else if(v[0]=="P"&&index==15&&!out.empty()){
            auto& planets=out.back().planets;
            Body& b=planets.emplace_back();
            b.name=v[1];b.type=v[2];b.radius=d(3);b.parent=std::stoi(v[4]);b.axis=d(5);
            b.period=d(6);b.ecc=d(7);b.phase=d(8);b.inclination=d(9);b.node=d(10);
            b.seed=std::stoul(v[11]);b.clouds=d(12);b.ring=std::stoi(v[13])!=0;b.id=v[14];
            if(b.parent>=int(planets.size())-1||b.period<=0||b.ecc>=1||b.radius<=0)throw std::runtime_error("Invalid planetary orbit");
            ++count;
        }else throw std::runtime_error("Invalid galaxy row");
    }
    if(out.size()!=1024||out.front().id!="0,0,0"||count!=13226)throw std::runtime_error("Invalid galaxy release");
    for(auto& s:out){
        if(s.suns.empty()||s.suns.size()>2||s.planets.empty()||s.planets.size()>32)throw std::runtime_error("Incomplete system "+s.id);
        s.update(0);
    }
    return out;
}
}
