#pragma once
#include "fleet.hpp"
#include <cstdio>

namespace wjm {
struct Controls {
    double yaw=0, pitch=0, roll=0;
    bool thrust=false, brake=false, boost=false, stop=false;
};
struct Camera {
    V pos;
    Basis axes;
    double fov=50*deg;
};
enum class Drive { Cruise, Spool, Warp, Exit, Charge, Tunnel };
enum class Alert { None, Gravity, FieldOff, Canceled, Busy, SelectTarget, Cooldown, Arrival, Boundary, Aligned, Collision, LocalLock, Queued, Override, LocalArrival, Obstructed, Departed, Boarded, Far, Returning, Returned, TenderOnly, StandOff, Pulse };
struct Pilot {
    static constexpr double hullLength=10000;
    static constexpr double cruiseMax=6500, boostMax=19000;
    static constexpr double spoolTime=6.5, chargeTime=8, tunnelTime=2.2, exitTime=3;
    static constexpr double cLight=299792458.,gateSpeed=46000,warpSpeed=1.35*cLight, warpRamp=11.5;
    static constexpr double edge=8.4e9;
    static constexpr double tick=1./120.;
    std::vector<System> galaxy;
    Formation carrier;
    bool small()const{return carrier.away;}
    V capitalPos()const{return small()?carrier.pos:pos;}
    Basis capitalAxes()const{return small()?carrier.axes:craft;}
    double hullDistance()const{return small()?carrier.distance(pos):0.;}
    bool canBoard()const{return small()&&hullDistance()<=Formation::board;}
    double rated()const{return small()?Tender::top:cruiseMax;}
    int timeScale=1;
    void fastForward(){if(courseAssist||carrier.returning)timeScale=timeScale==1?4:timeScale==4?10:1;}
    int current=0, destination=1, pending=-1, nearest=0, localTarget=-1;
    double time=0,remainder=0,elapsed=0,cooldown=0,alertTime=0;
    uint64_t steps=0;
    Drive mode=Drive::Cruise;
    Alert alert=Alert::None;
    V pos,vel,spoolStartVel,jumpDrift,warpAxis,omega;
    Basis craft;
    double thrust=0, spoolVelocity=0, exitVelocity=0, stopSpeed=0, jumpFlash=0;
    bool brakes=false, arrivalAssist=false, courseAssist=false, resetHistory=true;
    bool aligned=false, warpQueued=false, flyingToTarget=false;
    double lookX=0,lookY=0;
    double camYaw=48*deg,camPitch=17*deg,camRange=11100;
    double wantYaw=camYaw,wantPitch=camPitch,wantRange=camRange;
    int viewMode=0;
    uint32_t jumps=0;
    std::vector<int> routes;
    explicit Pilot(std::vector<System> g):galaxy(std::move(g)){enter(0);}
    System& system(){return galaxy[current];}
    const System& system() const{return galaxy[current];}
    const Body& anchor() const{return system().planets[nearest];}
    double speed() const{return vel.len();}
    double altitude() const{return (pos-anchor().pos).len()-anchor().radius;}
    bool jumping() const{return mode==Drive::Charge||mode==Drive::Tunnel;}
    bool warping() const{return mode==Drive::Warp||mode==Drive::Exit||mode==Drive::Spool;}
    double jumpProgress()const{return mode==Drive::Tunnel?1:mode==Drive::Charge?sat(elapsed/chargeTime):0;}
    double field()const{
        if(small())return carrier.pulsePower*.37;
        if(mode==Drive::Spool)return .46*smooth(elapsed/spoolTime);
        if(mode==Drive::Warp)return .46+.54*smooth(elapsed/1.25);
        if(mode==Drive::Exit)return exitFX*(1-smooth(elapsed/exitTime));
        if(mode==Drive::Tunnel)return 1.;
        return 0;
    }
    double exitFX=0;
    double engine()const{
        return clamp(std::max({thrust*.86,field(),.44*jumpProgress(),sat(speed()/rated())*.16}),0.,1.);
    }
    double eta()const{
        switch(mode){
            case Drive::Spool:return spoolTime-elapsed;
            case Drive::Charge:return chargeTime-elapsed;
            case Drive::Tunnel:return tunnelTime-elapsed;
            case Drive::Exit:return exitTime-elapsed;
            default:return 0;
        }
    }
    void notify(Alert a,double secs=2.6){alert=a;alertTime=secs;}
    void cameraPreset(int n,bool snap=false){
        viewMode=n%3;
        wantYaw=viewMode==0?48*deg:viewMode==1?0:78*deg;
        wantPitch=viewMode==0?17*deg:viewMode==1?14*deg:9*deg;
        wantRange=viewMode==0?11100:viewMode==1?9600:11850;
        if(small()){
            wantYaw=viewMode==0?0:viewMode==1?37*deg:81*deg;
            wantPitch=viewMode==0?12*deg:viewMode==1?19*deg:8*deg;
            wantRange=viewMode==0?62:viewMode==1?67:63;
        }
        if(snap) { camYaw=wantYaw;camPitch=wantPitch;camRange=wantRange;resetHistory=true; }
        else wantYaw=camYaw+std::remainder(wantYaw-camYaw,tau);
    }
    void orbit(double dx,double dy) {
        wantYaw+=dx*.0043;
        wantPitch=clamp(wantPitch-dy*.0038,-82*deg,82*deg);
    }
    void zoom(double notches){wantRange=clamp(wantRange*std::exp(-notches*.115),small()?35.:6250.,small()?129.:36000.);}
    void steer(double dx,double dy){
        lookX=clamp(lookX+dx*.004,-1.,1.);
        lookY=clamp(lookY-dy*.004,-1.,1.);
        if(dx||dy)manual();
    }
    Camera camera() const {
        double rush=field(),extra=jumpProgress();
        double y=camYaw,p=camPitch;
        V offset=V{sin(y)*cos(p),sin(p),-cos(y)*cos(p)}*camRange;
        V aim=small()?V{0,4.6,3.6}:V{0,310,480};
        Basis axes=Basis::look(craft.transform(aim-offset),craft.u);
        return {pos+craft.transform(offset),axes,(50+7*rush+2*extra)*deg};
    }
    bool validArrival(const V& point)const{
        for(auto& b:system().planets)if((point-b.pos).len()<b.radius+b.clearance()+25000)return false;
        for(auto& s:system().suns)if((point-s.pos).len()<s.radius*1.09+50000)return false;
        return true;
    }
    void enter(int id) {
        carrier={};timeScale=1;
        int fromSystem=current;
        current=id;
        auto& sys=system();
        sys.update(time);
        int start=0;
        for(int k=0;k<int(sys.planets.size());k++){
            auto& p=sys.planets[k];
            if(p.parent<0&&(p.type=="lush"||p.type=="ocean")){start=k;break;}
        }
        const auto& home=sys.planets[start];
        cameraPreset(0,true);
        // Preserve a readable three-quarter silhouette on arrival. Align
        // the photographed hemisphere to the actual primary star direction.
        auto sun=(sys.suns[0].pos-home.pos).norm();
        craft={};
        auto raw=camera().axes;
        auto from=Basis::look(raw.transform(V{-.80,.55,.24}.norm()));
        double range=std::max(home.radius*(home.ring?2.15:1.50),home.radius+home.clearance()+85000);
        for(int i=0;i<24;i++){
            V skyUp=V{0,1,0}.rotate(sun,.84*i);
            Basis to=Basis::look(sun,skyUp);
            auto orient=[&](V v){return to.transform(from.inverse(v));};
            craft={orient({1,0,0}),orient({0,1,0}),orient({0,0,1})};
            V radial=-orient(raw.transform(V{.34,-.63,.70}.norm()));
            pos=home.pos+radial*range;
            if(validArrival(pos))break;
            if(i%5==4)range*=1.35;
        }
        mode=Drive::Cruise;elapsed=0;cooldown=id||jumps?3:0;thrust=0;
        vel={};omega={};lookX=lookY=0;brakes=arrivalAssist=courseAssist=false;pending=-1;
        localTarget=-1;resetHistory=true;
        aligned=warpQueued=flyingToTarget=false;
        nearest=start;
        routes.clear();
        for(int i=0;i<(int)galaxy.size();++i)if(i!=current)routes.push_back(i);
        std::sort(routes.begin(),routes.end(),[&](int a,int b){
            return (galaxy[a].cell-sys.cell).len2()<(galaxy[b].cell-sys.cell).len2();
        });
        destination=jumps&&fromSystem!=id?fromSystem:routes.front();
    }
    void select(int id){
        if(id>=0&&id<(int)galaxy.size()&&id!=current&&!jumping())destination=id;
    }
    void cycle(int delta){
        auto it=std::find(routes.begin(),routes.end(),destination);
        int n=(int)routes.size(),i=int(it-routes.begin());
        select(routes[(i+delta+n)%n]);
    }
    void target(int id){
        if(mode!=Drive::Cruise){notify(Alert::Busy);return;}
        courseAssist=id>=0&&id<(int)system().planets.size();
        localTarget=courseAssist?id:-1;
        warpQueued=aligned=carrier.returning=carrier.pulse=false;timeScale=1;
        lookX=lookY=0;
        if(courseAssist)notify(Alert::LocalLock);
        else alert=Alert::None;
    }
    void manual(){
        if(courseAssist||carrier.returning)notify(Alert::Override);
        courseAssist=aligned=warpQueued=carrier.returning=false;timeScale=1;
    }
    double targetAngle()const{
        if(localTarget<0)return 0;
        V aim=(system().planets[localTarget].pos-pos).norm();
        return acos(clamp(craft.f.dot(aim),-1.,1.))/deg;
    }
    void jump(){
        if(small()){notify(Alert::TenderOnly);return;}
        if(mode==Drive::Charge){cancel();return;}
        if(mode!=Drive::Cruise){notify(Alert::Busy);return;}
        if(cooldown>0){notify(Alert::Cooldown);return;}
        if(destination<0||destination>=(int)galaxy.size()||destination==current){notify(Alert::SelectTarget);return;}
        mode=Drive::Charge;pending=destination;elapsed=0;jumpDrift=vel;
        courseAssist=aligned=warpQueued=false;timeScale=1;alert=Alert::None;
    }
    // Ray vs expanded spheres. Use the first crossing, never just the endpoint.
    double clearFrom(V origin,V direction,double padding=0)const{
        double first=1e40;
        auto sphere=[&](V c,double radius){
            V d=c-origin;
            double along=d.dot(direction);
            if(along<=0)return;
            double sq=radius*radius-std::max(0.,d.len2()-along*along);
            if(sq>0)first=std::min(first,std::max(0.,along-sqrt(sq)));
        };
        for(auto& b:system().planets)sphere(b.pos,b.radius+b.clearance()+padding);
        for(auto& s:system().suns)sphere(s.pos,s.radius*1.08+padding);
        return first;
    }
    double freePath(V direction,double padding=0)const{return clearFrom(pos,direction,padding);}
    void warp(){
        if(mode==Drive::Spool||mode==Drive::Warp){cancel();return;}
        if(mode!=Drive::Cruise){notify(Alert::Busy);return;}
        if(courseAssist&&!aligned){
            warpQueued=!warpQueued;notify(warpQueued?Alert::Queued:Alert::LocalLock);return;
        }
        if(small()){
            manual();carrier.pulse=!carrier.pulse;
            notify(carrier.pulse?Alert::Pulse:Alert::FieldOff);return;
        }
        if(cooldown>0){notify(Alert::Cooldown);return;}
        warpQueued=false;
        if(pos.len()>edge-300000&&pos.dot(craft.f)>0){notify(Alert::Boundary);return;}
        if(freePath(craft.f,90000)<240000){notify(Alert::Gravity);return;}
        flyingToTarget=courseAssist&&aligned;
        if(flyingToTarget){
            const auto& b=system().planets.at(localTarget);
            const double distance=(b.pos-pos).len()-b.radius-b.clearance();
            if(freePath(craft.f,180000)+182000<distance){notify(Alert::Obstructed,4);return;}
        }
        mode=Drive::Spool;elapsed=0;warpAxis=craft.f;spoolStartVel=vel;
        spoolVelocity=std::max(0.,vel.dot(craft.f));
        courseAssist=aligned=false;timeScale=1;alert=Alert::None;
    }
    void disengage(bool autoExit=false,double space=1e40){
        exitFX=field();exitVelocity=speed();warpAxis=vel.len()>0?vel.norm():craft.f;
        mode=Drive::Exit;elapsed=0;arrivalAssist=autoExit;
        stopSpeed=autoExit?0:std::min(cruiseMax,exitVelocity);
        // Integral of a quintic evaluated on the *right* endpoints of the
        // 120 Hz ticks. The current tick is still moving at the entry speed.
        const double usable=space-speed()*tick-12000-stopSpeed*(exitTime+tick)*.5;
        exitVelocity=clamp(2*usable/(exitTime-tick),0.,exitVelocity);
        notify(autoExit?Alert::Gravity:Alert::FieldOff,3);
    }
    void cancel() {
        if(mode==Drive::Charge){mode=Drive::Cruise;pending=-1;elapsed=0;notify(Alert::Canceled);}
        else if(mode==Drive::Warp||mode==Drive::Spool)disengage();
        else if(mode==Drive::Cruise){manual();carrier.pulse=false;}
    }
    double rateLimit()const {
        if(small())return deg*mix(54.,19.,sat(speed()/Tender::fast))/(1+carrier.pulsePower*8);
        double v=speed()/cruiseMax;
        return deg*(.111+1.20/(1+6*v+16*v*v))/(1+std::max(0.,v-1)*.72);
    }
    double turnRadius()const{
        double w=std::hypot(omega.x,omega.y);
        return w<1e-6?0:speed()/w;
    }
    void transfer(){
        if(mode!=Drive::Cruise){notify(Alert::Busy);return;}
        if(small()&&!canBoard()){notify(Alert::Far,4);return;}
        manual();localTarget=-1;lookX=lookY=0;thrust=0;brakes=false;
        if(!small()){
            carrier={};carrier.away=true;
            carrier.pos=pos;carrier.axes=craft;carrier.vel=vel;carrier.spin=omega;
            // Launch parallel to the carrier's drift. Controls and velocity
            // readout are relative to her inertial frame for the whole sortie.
            pos=carrier.pos+craft.transform({2190,566,-2310});
            craft=Basis::look(craft.transform(V{-.30,-.048,1}),craft.u);
            vel=omega=V{};
            notify(Alert::Departed,4.);
        }else{
            pos=carrier.pos;vel=carrier.vel;omega=carrier.spin;craft=carrier.axes;
            carrier={};
            notify(Alert::Boarded);
        }
        cameraPreset(0,true);resetHistory=true;
    }
    void flyHome(){
        if(!small())return;
        if(carrier.returning){manual();return;}
        manual();localTarget=-1;carrier.pulse=false;
        carrier.returning=true;lookX=lookY=0;
        notify(Alert::Returning);
    }
    void coastCapital(){
        const double dt=tick;
        carrier.life+=dt;
        carrier.spin=carrier.spin*std::exp(-dt/7.6);
        carrier.axes.turn(carrier.spin.x*dt,carrier.spin.y*dt,carrier.spin.z*dt);
        V move=carrier.vel*dt;
        if(move.len2()>.001&&(clearFrom(carrier.pos,move.norm())<move.len()+1000||
           ((carrier.pos+move).len()>edge-20000&&carrier.pos.dot(move)>0))){
            move=carrier.vel=V{};
        }
        // Station-keeping near an advancing orbital body.
        auto next=carrier.pos+move;
        for(const auto& b:system().planets){
            auto delta=next-b.pos;
            if(delta.len()<b.radius+b.clearance()+250){
                next=b.pos+delta.norm()*(b.radius+b.clearance()+250);carrier.vel={};
            }
        }
        pos+=next-carrier.pos;carrier.pos=next;
    }
    void flyTender(const Controls& in){
        const double dt=tick,v=speed();
        bool wasPulse=carrier.pulsePower>0;
        if(in.stop||in.brake||carrier.returning)carrier.pulse=false;
        carrier.pulsePower=approach(carrier.pulsePower,carrier.pulse?1.:0.,dt/(carrier.pulse?Tender::spool:.75));
        if(carrier.returning){
            V goal=carrier.contact(pos)-pos;
            double remaining=goal.len()-675;
            if(remaining>0&&freePath(goal.norm())+5<remaining){
                manual();notify(Alert::Obstructed,5);return;
            }
            if(remaining<6&&v<12){
                vel={};thrust=0;manual();notify(Alert::Returned,5);return;
            }
            // Slow with the square root of the remaining stopping distance. At
            // interplanetary distances compress the cruise only, never teleport.
            double target=std::min(2.e7,std::max(0.,remaining)*.45);
            if(remaining<35000)target=std::min(target,sqrt(std::max(0.,remaining)*300));
            double align=smooth((craft.f.dot(goal.norm())+.15)/1.15);
            V diff=goal.norm()*(target*align)-vel;
            double accel=std::max(210.,std::max(v,target)*1.15);
            vel+=diff.norm()*std::min(diff.len(),dt*accel);
            brakes=v>target*align+1;
            thrust=mix(thrust,brakes?0:sat(target/500),1-exp(-dt*4));
            return;
        }
        const double top=carrier.pulse?mix(Tender::fast,Tender::pulse,smooth(carrier.pulsePower)):in.boost?Tender::fast:Tender::top;
        double closing=v*v/(2*Tender::fieldBrake)+250.;
        if(carrier.pulse&&(freePath(craft.f,2100)<closing||
            Envelope::sweep(carrier.local(pos),carrier.axes.inverse(craft.f),230)<closing)){
            carrier.pulse=false;notify(Alert::Gravity);
        }
        brakes=in.stop||in.brake||(!carrier.pulse&&v>Tender::fast+.1)||(courseAssist&&v>.2);
        double command=(!brakes&&(in.thrust||in.boost||carrier.pulse))?1.:0.;
        thrust=mix(thrust,command,1-exp(-dt/(command?.39:.21)));
        if(brakes){
            const double decel=wasPulse||v>Tender::fast?Tender::fieldBrake:
                in.stop?std::max(Tender::brake,v/1.15):Tender::brake;
            vel=vel.norm()*std::max(0.,v-decel*dt);
            if(v<=decel*dt)thrust=0;
        }else{
            double accel=carrier.pulse?Tender::fieldAccel:in.boost?Tender::boost:Tender::thrust;
            V lateral=vel-craft.f*vel.dot(craft.f);
            vel-=lateral*std::min(1-exp(-dt*2.2),dt*(in.boost?210.:120.)/std::max(.1,lateral.len()));
            vel+=craft.f*(accel*thrust*dt);
            if(vel.len2()>top*top)vel=vel.norm()*std::max(top,v-120*dt);
        }
    }
    void hullGuard(){
        V a=carrier.local(pos);
        double dist=Envelope::sweep(a,carrier.axes.inverse(vel.norm()),Formation::standOff);
        if(dist<vel.len()*tick+1){
            vel=vel.norm()*std::max(0.,(dist-1)/tick);carrier.pulse=false;
            thrust=0;brakes=true;notify(Alert::StandOff,1.2);
        }
        // A turning 10 km bow can sweep across the launch point even at rest.
        for(int k=0;k<4;k++){
            V surface=carrier.contact(pos),gap=pos-surface;
            if(gap.len()>=Formation::standOff)break;
            V away=gap.len()>.01?gap.norm():carrier.axes.u;
            pos=surface+away*(Formation::standOff+1);
            if(vel.dot(away)<0)vel-=away*vel.dot(away);
            carrier.pulse=false;
        }
    }
    void simulate(const Controls& in,double dt){
        // Fixed steps make the stored momentum and charge times independent of
        // DLSS-generated presentation frames. The caller caps pauses/minimization.
        remainder+=std::max(0.,dt);
        while(remainder>=tick-1.e-12){
            remainder-=tick;
            for(int n=0;n<timeScale;++n)step(in);
        }
    }
    void step(const Controls& in){
        constexpr double dt=tick;
        ++steps;time+=dt;elapsed+=dt;
        cooldown=std::max(0.,cooldown-dt);
        if((alertTime-=dt)<=0)alert=Alert::None;
        jumpFlash=std::max(0.,jumpFlash-dt*1.25);
        const double a=1-std::exp(-dt*6.);
        camYaw=mix(camYaw,wantYaw,a);camPitch=mix(camPitch,wantPitch,a);camRange=mix(camRange,wantRange,a);
        system().update(time);
        if(small())coastCapital();
        bool lock=mode!=Drive::Cruise;
        double yaw=clamp(in.yaw+lookX,-1.,1.);
        double pitch=clamp(in.pitch+lookY,-1.,1.);
        lookX*=std::exp(-dt*1.8);lookY*=std::exp(-dt*1.8);
        if(in.yaw||in.pitch||in.stop)manual();
        if(carrier.returning&&(in.thrust||in.boost||in.brake||in.roll))manual();
        if(!lock&&(courseAssist||carrier.returning)){
            V toward=((carrier.returning?carrier.contact(pos):system().planets.at(localTarget).pos)-pos).norm();
            V aim=craft.inverse(toward);
            double arc=acos(clamp(aim.z,-1.,1.)),side=std::hypot(aim.x,aim.y);
            // Follow the shorter great-circle arc even near the pole or when
            // the ship has rolled. Only trim the last 0.03 degrees of error.
            double az=side<1.e-10?arc:arc*aim.x/side,el=side<1.e-10?0.:arc*aim.y/side;
            double lim=rateLimit();
            double kp=small()?4.7:.43,kd=small()?.86:2.29;
            yaw=clamp((az*kp-omega.x*kd)/lim,-1.,1.);
            pitch=clamp((el*kp-omega.y*kd)/(.84*lim),-1.,1.);
            if(!carrier.returning&&((arc<.0005&&std::hypot(omega.x,omega.y)<.00085)||(aligned&&arc<.001))){
                craft=Basis::look(toward,craft.u);
                omega.x=omega.y=yaw=pitch=0;
                if(!aligned)notify(Alert::Aligned);
                aligned=true;timeScale=1;
                if(warpQueued&&cooldown<=0){warp();lock=mode!=Drive::Cruise;}
            }else aligned=false;
        }
        if(lock){yaw=0;pitch=0;}
        double limit=rateLimit();
        double mul=1/std::max(1.,std::hypot(yaw,pitch));
        double k=1-std::exp(-dt/(lock?.90:small()?.32:courseAssist?5.4:7.6));
        omega.x=mix(omega.x,yaw*mul*limit,k);
        omega.y=mix(omega.y,pitch*mul*limit*.84,k);
        omega.z=mix(omega.z,(lock?0:-in.roll)*(small()?76.:1.62)*deg,k);
        if(!lock)craft.turn(omega.x*dt,omega.y*dt,omega.z*dt);
        brakes=false;
        if(in.stop&&mode!=Drive::Cruise)cancel();
        switch(mode){
            case Drive::Cruise:{
                if(small()){flyTender(in);break;}
                brakes=in.stop||in.brake||(courseAssist&&!in.thrust&&!in.boost&&speed()>.01);
                const double command=brakes?0:(in.thrust||in.boost)?1:0;
                thrust=mix(thrust,command,1-std::exp(-dt/(command>thrust?7.8:4.9)));
                double vmax=in.boost?boostMax:cruiseMax;
                double speed0=speed();
                // Main drive has a long spin-up, diminishing authority near
                // rated speed and no instant response to a change in heading.
                double acceleration=(in.boost?236:107)*thrust*(1-smooth((speed0/vmax-.76)/.26));
                if(brakes){
                    double decel=in.stop?365:135;
                    vel=vel.norm()*std::max(0.,speed0-dt*decel);
                    thrust=approach(thrust,0,dt*3);
                    if(speed0<=dt*decel)thrust=0;
                }else{
                    const double along=craft.f.dot(vel);
                    const V transverse=vel-craft.f*along;
                    vel+=craft.f*(acceleration*dt);
                    // Do not rotate the velocity with the model. Stern and bow
                    // drift before the manoeuvring thrusters bring them in line.
                    vel-=transverse*std::min(1-std::exp(-dt/(21.+speed0/900)),dt*25/std::max(.1,transverse.len()));
                    if(vel.len2()>vmax*vmax&&command>0)vel=vel.norm()*std::max(vmax,speed0-190*dt);
                    if(vel.len2()<.01&&thrust<.001)vel={};
                }
                break;
            }
            case Drive::Spool:{
                double t=sat(elapsed/spoolTime),r=t*t*(2-t);
                thrust=mix(thrust,1.,a*.24);
                vel=spoolStartVel*(1-r)+warpAxis*(gateSpeed*r);
                if(elapsed+1e-8>=spoolTime){elapsed=0;mode=Drive::Warp;}
                break;
            }
            case Drive::Warp:{
                double t=sat(elapsed/warpRamp);
                double v=mix(gateSpeed,warpSpeed,t*t*t*t*(5-4*t));
                vel=warpAxis*v;
                double safe=freePath(warpAxis,200000);
                double along=pos.dot(warpAxis);
                double wall=sqrt(std::max(0.,edge*edge-pos.len2()+along*along))-along;
                if(std::min(safe,wall)<=v*(exitTime+dt)*.5+12000){
                    disengage(true,std::min(safe,wall));
                    if(wall<safe)notify(Alert::Boundary,4);
                }
                break;
            }
            case Drive::Exit:{
                double t=sat(elapsed/exitTime);
                double w=t*t*t*(t*(t*6-15)+10);
                vel=warpAxis*mix(exitVelocity,stopSpeed,w);thrust=1-w;brakes=true;
                if(elapsed+1.e-8>=exitTime){
                    mode=Drive::Cruise;elapsed=0;cooldown=1.8;
                    if(arrivalAssist&&flyingToTarget&&localTarget>=0){
                        auto& b=system().planets[localTarget];
                        if((b.pos-pos).len()-b.radius<b.clearance()+3.e6)notify(Alert::LocalArrival,4);
                    }
                    arrivalAssist=flyingToTarget=false;
                }
                break;
            }
            case Drive::Charge:{
                double t=sat(elapsed/chargeTime);
                vel=jumpDrift*(1-smooth(t));thrust*=1-a;
                if(elapsed+1e-8>=chargeTime){mode=Drive::Tunnel;elapsed=0;vel={};resetHistory=true;}
                break;
            }
            case Drive::Tunnel:{
                if(elapsed+1e-8>=tunnelTime){
                    ++jumps;enter(pending);
                    jumpFlash=1;notify(Alert::Arrival,4);return;
                }
                break;
            }
        }
        if(small())hullGuard();
        V delta=vel*dt;
        if(delta.len2()>0){
            double clear=freePath(delta.norm());
            if(clear<=delta.len()){
                delta=delta.norm()*std::max(0.,clear-50);
                vel={};thrust=0;
                if(warping()){mode=Drive::Cruise;elapsed=0;cooldown=1.8;}
                notify(Alert::Collision);
            }
        }
        pos+=delta;
        if(pos.len()>edge){
            pos=pos.norm()*edge;
            vel={};thrust=0;
            if(warping())mode=Drive::Cruise;
            notify(Alert::Boundary);
        }
        double best=1e100;
        for(size_t i=0;i<system().planets.size();++i){
            const Body& b=system().planets[i];
            V delta=pos-b.pos;
            double alt=delta.len()-b.radius;
            if(alt<best){best=alt;nearest=(int)i;}
            if(alt<b.clearance())pos=b.pos+delta.norm()*(b.radius+b.clearance()+1);
        }
    }
};
}
