#pragma once
#include "galaxy.hpp"

namespace wjm {
// Circumscribed sections in metres, measured after the axes were fixed.
// The shape is asymmetric along Z, with a narrow stern and a wide split bow.
struct Envelope {
    struct Section {double start,end,beam,low,high;};
    static constexpr Section sections[]={
        {-5010,-4410,350,-250,250},{-4510,-3940,610,-420,430},
        {-4080,-2490,1205,-835,835},{-2510,940,1160,-835,835},
        {920,2600,1246,-755,695},{2580,3540,1215,-665,675},
        {3510,4540,1120,-355,600},{4510,5010,760,-130,555}
    };
    static V contact(V pos){
        double dist=1e100;V best;
        for(auto& b:sections){
            V pt{clamp(pos.x,-b.beam,b.beam),clamp(pos.y,b.low,b.high),clamp(pos.z,b.start,b.end)};
            auto len=(pos-pt).len2();
            if(len<dist){dist=len;best=pt;}
        }
        return best;
    }
    static double sweep(V p,V d,double pad){
        double nearest=1e40;
        for(auto& b:sections){
            double near=-1.e40,far=1.e40;
            auto slab=[&](double origin,double direction,double min,double max){
                if(std::abs(direction)<1.e-10)return origin>min-pad&&origin<max+pad;
                double t0=(min-pad-origin)/direction,t1=(max+pad-origin)/direction;
                if(t1<t0)std::swap(t0,t1);
                near=std::max(near,t0);far=std::min(far,t1);return near<=far;
            };
            if(slab(p.x,d.x,-b.beam,b.beam)&&slab(p.y,d.y,b.low,b.high)
                &&slab(p.z,d.z,b.start,b.end)&&far>0&&near>=0)nearest=std::min(nearest,near);
        }
        return nearest;
    }
};
struct Formation {
    V pos,vel,spin;
    Basis axes;
    bool away=false,returning=false,pulse=false;
    double pulsePower=0;
    double throttle=0;
    double life=0;
    V local(V pt)const{return axes.inverse(pt-pos);}
    V contact(V pt)const{return pos+axes.transform(Envelope::contact(local(pt)));}
    double distance(V pt)const{return (pt-contact(pt)).len();}
    static constexpr double standOff=165., board=1500.;
};
// Matched to the existing HALCYON VII's flight-drive constants.
struct Tender {
    static constexpr double thrust=35,boost=150,brake=72,spool=2.6;
    static constexpr double top=500,fast=1500,pulse=32000,fieldAccel=2400,fieldBrake=7200;
};
}
