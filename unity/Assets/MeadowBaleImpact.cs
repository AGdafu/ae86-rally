using UnityEngine;
using System.Collections.Generic;

public class MeadowBaleImpact : MonoBehaviour {
    public int variation;
    [System.NonSerialized] public List<Rigidbody> storedStack;
    Collider baleShape, passingCar;

    void Awake(){ baleShape=GetComponent<Collider>(); }

    void OnCollisionEnter(Collision collision){
        var car=collision.rigidbody;
        if(!car || !car.TryGetComponent<CourseContactProbe>(out _))return;
        passingCar=collision.collider;
        Physics.IgnoreCollision(baleShape,passingCar);
        var body=GetComponent<Rigidbody>();
        if(storedStack!=null && body.constraints==RigidbodyConstraints.FreezeAll){
            foreach(var bale in storedStack){bale.constraints=RigidbodyConstraints.None;bale.WakeUp();}
        }
        var right=car.transform.right;
        var offset=Vector3.Dot(body.position-car.position,right);
        var side=Mathf.Abs(offset)>.05f?Mathf.Sign(offset):(variation==1?-1:1);
        var speed=collision.relativeVelocity.magnitude;
        var kick=right*side*Mathf.Clamp(3.1f+speed*.12f,3.1f,5f)
            + Vector3.up*Mathf.Clamp(speed*(.08f+.055f*variation),1.3f,4.5f);
        body.AddForceAtPosition(kick,Vector3.Lerp(body.worldCenterOfMass,collision.GetContact(0).point,.45f),ForceMode.VelocityChange);
    }

    public void RearmWhenClear(){
        if(!passingCar || baleShape.bounds.Intersects(passingCar.bounds))return;
        RestoreContact();
    }

    public void RestoreContact(){
        if(passingCar)Physics.IgnoreCollision(baleShape,passingCar,false);
        passingCar=null;
    }
}
